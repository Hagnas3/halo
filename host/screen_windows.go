package main

import (
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"syscall"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	powrprof = windows.NewLazySystemDLL("powrprof.dll")
	wtsapi32 = windows.NewLazySystemDLL("wtsapi32.dll")

	pSetDpiCtx        = user32.NewProc("SetProcessDpiAwarenessContext")
	pEnumMonitors     = user32.NewProc("EnumDisplayMonitors")
	pGetMonitorInfo   = user32.NewProc("GetMonitorInfoW")
	pGetSystemMetrics = user32.NewProc("GetSystemMetrics")
	pGetCursorInfo    = user32.NewProc("GetCursorInfo")
	pSendInput        = user32.NewProc("SendInput")
	pVkKeyScan        = user32.NewProc("VkKeyScanW")
	pMapVirtualKey    = user32.NewProc("MapVirtualKeyW")
	pLockWorkStation  = user32.NewProc("LockWorkStation")
	pOpenInputDesktop = user32.NewProc("OpenInputDesktop")
	pSetThreadDesktop = user32.NewProc("SetThreadDesktop")
	pGetThreadDesktop = user32.NewProc("GetThreadDesktop")
	pCloseDesktop     = user32.NewProc("CloseDesktop")
	pGetUserObject    = user32.NewProc("GetUserObjectInformationW")
	pGetDC            = user32.NewProc("GetDC")
	pReleaseDC        = user32.NewProc("ReleaseDC")

	pCreateCompatibleDC = gdi32.NewProc("CreateCompatibleDC")
	pDeleteDC           = gdi32.NewProc("DeleteDC")
	pCreateDIBSection   = gdi32.NewProc("CreateDIBSection")
	pSelectObject       = gdi32.NewProc("SelectObject")
	pDeleteObject       = gdi32.NewProc("DeleteObject")
	pBitBlt             = gdi32.NewProc("BitBlt")

	pGetIconInfo      = user32.NewProc("GetIconInfo")
	pCopyIcon         = user32.NewProc("CopyIcon")
	pDestroyIcon      = user32.NewProc("DestroyIcon")
	pLoadCursor       = user32.NewProc("LoadCursorW")
	pDrawIconEx       = user32.NewProc("DrawIconEx")
	pMonitorFromPoint = user32.NewProc("MonitorFromPoint")
	pMetricsForDpi    = user32.NewProc("GetSystemMetricsForDpi")
	pGetObject        = gdi32.NewProc("GetObjectW")
	pGdiFlush         = gdi32.NewProc("GdiFlush")
	pGetDpiForMonitor = windows.NewLazySystemDLL("shcore.dll").NewProc("GetDpiForMonitor")

	pSetSuspendState = powrprof.NewProc("SetSuspendState")
	pWTSDisconnect   = wtsapi32.NewProc("WTSDisconnectSession")
)

type rect struct{ L, T, R, B int32 }

type winScreen struct{}

func newScreen() Screen {
	// Per-monitor DPI awareness, otherwise sizes and clicks are off on scaled displays.
	pSetDpiCtx.Call(^uintptr(3)) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 (-4)
	return winScreen{}
}

type monitorInfo struct {
	Size          uint32
	Monitor, Work rect
	Flags         uint32
}

// One callback for the whole process: Go never frees Windows callbacks.
var monitorCB = windows.NewCallback(func(h, dc, r, out uintptr) uintptr {
	mi := monitorInfo{}
	mi.Size = uint32(unsafe.Sizeof(mi))
	if ok, _, _ := pGetMonitorInfo.Call(h, uintptr(unsafe.Pointer(&mi))); ok != 0 {
		list := *(**[]Monitor)(unsafe.Pointer(&out))
		m := mi.Monitor
		*list = append(*list, Monitor{int(m.L), int(m.T), int(m.R - m.L), int(m.B - m.T), mi.Flags&1 != 0})
	}
	return 1
})

func (winScreen) Monitors() []Monitor {
	list := new([]Monitor)
	pEnumMonitors.Call(0, 0, monitorCB, uintptr(unsafe.Pointer(list)))
	ms := *list
	for i := range ms { // the primary monitor comes first
		if ms[i].Primary {
			ms[0], ms[i] = ms[i], ms[0]
			break
		}
	}
	return ms
}

func desktopName(h uintptr) string {
	var buf [128]uint16
	var n uint32
	if ok, _, _ := pGetUserObject.Call(h, 2 /* UOI_NAME */, uintptr(unsafe.Pointer(&buf)), unsafe.Sizeof(buf), uintptr(unsafe.Pointer(&n))); ok == 0 {
		return ""
	}
	return windows.UTF16ToString(buf[:])
}

const desktopAccess = 0x10000000 // GENERIC_ALL

// followDesktop moves this thread to whichever desktop has the user's input:
// the normal one, or the lock/sign-in screen. Reaching the latter needs SYSTEM.
func followDesktop() error {
	in, _, err := pOpenInputDesktop.Call(0, 0, desktopAccess)
	if in == 0 {
		return fmt.Errorf("open input desktop: %w", err)
	}
	cur, _, _ := pGetThreadDesktop.Call(uintptr(windows.GetCurrentThreadId()))
	if desktopName(in) == desktopName(cur) {
		pCloseDesktop.Call(in)
		return nil
	}
	if ok, _, err := pSetThreadDesktop.Call(in); ok == 0 {
		pCloseDesktop.Call(in)
		return fmt.Errorf("switch desktop: %w", err)
	}
	pCloseDesktop.Call(cur)
	return nil
}

func (winScreen) Locked() bool {
	in, _, _ := pOpenInputDesktop.Call(0, 0, 1 /* DESKTOP_READOBJECTS */)
	if in == 0 {
		return true
	}
	defer pCloseDesktop.Call(in)
	return desktopName(in) != "Default"
}

type gdiGrabber struct {
	dc, bmp, old uintptr
	pix          []byte
	w, h         int
}

func (winScreen) NewGrabber() Grabber { return &gdiGrabber{} }

type bitmapInfo struct {
	Size          uint32
	Width, Height int32
	Planes, Bits  uint16
	Compression   uint32
	_             [5]uint32
	_             [4]byte
}

func (g *gdiGrabber) Close() {
	if g.dc != 0 {
		pSelectObject.Call(g.dc, g.old)
		pDeleteObject.Call(g.bmp)
		pDeleteDC.Call(g.dc)
	}
	*g = gdiGrabber{}
}

func (g *gdiGrabber) Grab(m Monitor) (Shot, error) {
	if err := followDesktop(); err != nil {
		return Shot{}, err
	}
	screen, _, err := pGetDC.Call(0)
	if screen == 0 {
		return Shot{}, fmt.Errorf("GetDC: %w", err)
	}
	defer pReleaseDC.Call(0, screen)
	if g.w != m.W || g.h != m.H || g.dc == 0 {
		g.Close()
		bi := bitmapInfo{Size: 40, Width: int32(m.W), Height: -int32(m.H), Planes: 1, Bits: 32}
		var bits unsafe.Pointer
		g.dc, _, _ = pCreateCompatibleDC.Call(screen)
		g.bmp, _, err = pCreateDIBSection.Call(screen, uintptr(unsafe.Pointer(&bi)), 0, uintptr(unsafe.Pointer(&bits)), 0, 0)
		if g.bmp == 0 || bits == nil {
			pDeleteDC.Call(g.dc)
			g.dc = 0
			return Shot{}, fmt.Errorf("CreateDIBSection: %w", err)
		}
		g.old, _, _ = pSelectObject.Call(g.dc, g.bmp)
		g.pix = unsafe.Slice((*byte)(bits), m.W*m.H*4)
		g.w, g.h = m.W, m.H
	}
	const srcCopy, captureBlt = 0x00CC0020, 0x40000000
	ok, _, err := pBitBlt.Call(g.dc, 0, 0, uintptr(m.W), uintptr(m.H), screen, uintptr(m.X), uintptr(m.Y), srcCopy|captureBlt)
	if ok == 0 {
		return Shot{}, fmt.Errorf("BitBlt: %w", err)
	}
	return Shot{Pix: g.pix, W: m.W, H: m.H}, nil
}

func (winScreen) Cursor() Cursor {
	ci := struct {
		Size, Flags uint32
		Cursor      uintptr
		X, Y        int32
	}{}
	ci.Size = uint32(unsafe.Sizeof(ci))
	ok, _, _ := pGetCursorInfo.Call(uintptr(unsafe.Pointer(&ci)))
	c := Cursor{X: int(ci.X), Y: int(ci.Y), OK: ok != 0}
	if ci.Flags&1 != 0 { // CURSOR_SHOWING
		c.ID = ci.Cursor
	}
	return c
}

type iconInfo struct {
	Icon        int32
	HotX, HotY  uint32
	Mask, Color uintptr
}

type bitmap struct {
	Type, W, H, Stride int32
	Planes, Bits       uint16
	Data               uintptr
}

// CursorShape reads the pointer image by drawing it on black and on white:
// where the two agree it is solid, and where they differ it is see-through.
func (winScreen) CursorShape(id uintptr, m Monitor) (Shape, error) {
	// Work on a copy, because the pointer belongs to another program. If that
	// fails, the standard arrow at least has the right look and size.
	if h, _, _ := pCopyIcon.Call(id); h != 0 {
		defer pDestroyIcon.Call(h)
		id = h
	} else {
		id, _, _ = pLoadCursor.Call(0, 32512 /* IDC_ARROW */)
	}
	var ii iconInfo
	if ok, _, err := pGetIconInfo.Call(id, uintptr(unsafe.Pointer(&ii))); ok == 0 {
		return Shape{}, fmt.Errorf("GetIconInfo: %w", err)
	}
	defer pDeleteObject.Call(ii.Mask)
	defer pDeleteObject.Call(ii.Color)
	var bm bitmap
	src := ii.Color
	if src == 0 {
		src = ii.Mask
	}
	if n, _, err := pGetObject.Call(src, unsafe.Sizeof(bm), uintptr(unsafe.Pointer(&bm))); n == 0 {
		return Shape{}, fmt.Errorf("GetObject: %w", err)
	}
	w, h := int(bm.W), int(bm.H)
	if ii.Color == 0 {
		h /= 2 // black-and-white pointers stack two masks
	}
	if w <= 0 || h <= 0 || w > 512 || h > 512 {
		return Shape{}, errors.New("odd pointer size")
	}

	screen, _, _ := pGetDC.Call(0)
	defer pReleaseDC.Call(0, screen)
	dc, _, _ := pCreateCompatibleDC.Call(screen)
	defer pDeleteDC.Call(dc)
	bi := bitmapInfo{Size: 40, Width: int32(w), Height: -int32(h), Planes: 1, Bits: 32}
	var bits unsafe.Pointer
	dib, _, err := pCreateDIBSection.Call(screen, uintptr(unsafe.Pointer(&bi)), 0, uintptr(unsafe.Pointer(&bits)), 0, 0)
	if dib == 0 || bits == nil {
		return Shape{}, fmt.Errorf("CreateDIBSection: %w", err)
	}
	defer pDeleteObject.Call(dib)
	old, _, _ := pSelectObject.Call(dc, dib)
	defer pSelectObject.Call(dc, old)
	pix := unsafe.Slice((*byte)(bits), w*h*4)
	draw := func(bg byte) ([]byte, error) {
		for i := range pix {
			pix[i] = bg
		}
		if ok, _, err := pDrawIconEx.Call(dc, 0, 0, id, uintptr(w), uintptr(h), 0, 0, 3 /* DI_NORMAL */); ok == 0 {
			return nil, fmt.Errorf("DrawIconEx: %w", err)
		}
		pGdiFlush.Call()
		return append([]byte(nil), pix...), nil
	}
	black, err := draw(0)
	if err != nil {
		return Shape{}, err
	}
	white, err := draw(255)
	if err != nil {
		return Shape{}, err
	}
	png, err := shapePNG(black, white, w, h)
	if err != nil {
		return Shape{}, err
	}

	// Windows enlarges pointers on scaled displays without changing the image.
	sh := Shape{PNG: png, W: w, H: h, HX: int(ii.HotX), HY: int(ii.HotY)}
	if want := cursorSize(m); want > w {
		sh.W, sh.H = want, h*want/w
		sh.HX, sh.HY = sh.HX*want/w, sh.HY*want/w
	}
	return sh, nil
}

// cursorSize is the normal pointer width on the monitor, or 0 if unknown.
func cursorSize(m Monitor) int {
	if pGetDpiForMonitor.Find() != nil || pMetricsForDpi.Find() != nil {
		return 0
	}
	center := uint64(uint32(int32(m.X+m.W/2))) | uint64(uint32(int32(m.Y+m.H/2)))<<32
	mon, _, _ := pMonitorFromPoint.Call(uintptr(center), 2)
	var dx, dy uint32
	if hr, _, _ := pGetDpiForMonitor.Call(mon, 0, uintptr(unsafe.Pointer(&dx)), uintptr(unsafe.Pointer(&dy))); hr != 0 || dx == 0 {
		return 0
	}
	n, _, _ := pMetricsForDpi.Call(13 /* SM_CXCURSOR */, uintptr(dx))
	return int(int32(n))
}

// input mirrors INPUT on 64-bit Windows (40 bytes).
type input struct {
	Type uint32
	_    uint32
	data [32]byte
}

type mouseInput struct {
	DX, DY      int32
	Data, Flags uint32
	Time        uint32
	Extra       uintptr
}

type keyInput struct {
	Vk, Scan    uint16
	Flags, Time uint32
	Extra       uintptr
}

func mouse(dx, dy int32, data, flags uint32) input {
	i := input{Type: 0}
	*(*mouseInput)(unsafe.Pointer(&i.data)) = mouseInput{DX: dx, DY: dy, Data: data, Flags: flags}
	return i
}

const (
	keyExtended = 1
	keyUp       = 2
	keyUnicode  = 4
)

func key(vk uint16, up bool) input {
	i := input{Type: 1}
	scan, _, _ := pMapVirtualKey.Call(uintptr(vk), 0)
	k := keyInput{Vk: vk, Scan: uint16(scan)}
	if extended[vk] {
		k.Flags |= keyExtended
	}
	if up {
		k.Flags |= keyUp
	}
	*(*keyInput)(unsafe.Pointer(&i.data)) = k
	return i
}

func unicodeKey(u uint16, up bool) input {
	i := input{Type: 1}
	k := keyInput{Scan: u, Flags: keyUnicode}
	if up {
		k.Flags |= keyUp
	}
	*(*keyInput)(unsafe.Pointer(&i.data)) = k
	return i
}

func sendInputs(in ...input) error {
	if len(in) == 0 {
		return nil
	}
	n, _, err := pSendInput.Call(uintptr(len(in)), uintptr(unsafe.Pointer(&in[0])), unsafe.Sizeof(in[0]))
	if int(n) != len(in) {
		return fmt.Errorf("SendInput: %w", err)
	}
	return nil
}

var vks = map[string]uint16{
	"backspace": 0x08, "tab": 0x09, "enter": 0x0D, "shift": 0xA0, "ctrl": 0xA2, "alt": 0xA4,
	"esc": 0x1B, "space": 0x20, "pageup": 0x21, "pagedown": 0x22, "end": 0x23, "home": 0x24,
	"left": 0x25, "up": 0x26, "right": 0x27, "down": 0x28, "printscreen": 0x2C, "insert": 0x2D,
	"delete": 0x2E, "win": 0x5B, "mute": 0xAD, "voldown": 0xAE, "volup": 0xAF, "playpause": 0xB3,
}

var extended = map[uint16]bool{0x21: true, 0x22: true, 0x23: true, 0x24: true, 0x25: true,
	0x26: true, 0x27: true, 0x28: true, 0x2C: true, 0x2D: true, 0x2E: true, 0x5B: true}

func init() {
	for i := uint16(1); i <= 12; i++ {
		vks[fmt.Sprintf("f%d", i)] = 0x6F + i
	}
	for c := 'a'; c <= 'z'; c++ {
		vks[string(c)] = uint16(c - 'a' + 'A')
	}
	for c := '0'; c <= '9'; c++ {
		vks[string(c)] = uint16(c)
	}
}

func metric(i uintptr) float64 {
	v, _, _ := pGetSystemMetrics.Call(i)
	return float64(int32(v))
}

func (s winScreen) Input(m Monitor, e Event) error {
	if err := followDesktop(); err != nil {
		return err
	}
	const (
		moveFlag, absFlag, virtFlag = 0x0001, 0x8000, 0x4000
		wheelFlag, hwheelFlag       = 0x0800, 0x1000
	)
	switch e.T {
	case "move":
		x := float64(m.X) + min(1, max(0, e.X))*float64(m.W-1)
		y := float64(m.Y) + min(1, max(0, e.Y))*float64(m.H-1)
		vx, vy, vw, vh := metric(76), metric(77), metric(78), metric(79)
		return sendInputs(mouse(int32((x-vx)*65535/(vw-1)+.5), int32((y-vy)*65535/(vh-1)+.5), 0, moveFlag|absFlag|virtFlag))
	case "rel":
		return sendInputs(mouse(int32(e.X), int32(e.Y), 0, moveFlag))
	case "btn":
		down := map[string]uint32{"l": 0x02, "r": 0x08, "m": 0x20}[e.B]
		if down == 0 {
			return nil
		}
		if !e.D {
			down <<= 1
		}
		return sendInputs(mouse(0, 0, 0, down))
	case "wheel":
		var in []input
		if e.Y != 0 {
			in = append(in, mouse(0, 0, uint32(int32(e.Y)), wheelFlag))
		}
		if e.X != 0 {
			in = append(in, mouse(0, 0, uint32(int32(e.X)), hwheelFlag))
		}
		return sendInputs(in...)
	case "key": // hold or release
		var in []input
		for _, k := range e.K {
			if vk, ok := vks[k]; ok {
				in = append(in, key(vk, !e.D))
			}
		}
		return sendInputs(in...)
	case "combo": // press in order, release in reverse
		var in []input
		for _, k := range e.K {
			if vk, ok := vks[k]; ok {
				in = append(in, key(vk, false))
			}
		}
		for i := len(e.K) - 1; i >= 0; i-- {
			if vk, ok := vks[e.K[i]]; ok {
				in = append(in, key(vk, true))
			}
		}
		return sendInputs(in...)
	case "text":
		return s.typeText(e.S)
	}
	return nil
}

func (s winScreen) typeText(text string) error {
	var in []input
	locked := s.Locked()
	for _, r := range text {
		if r == '\n' {
			in = append(in, key(0x0D, false), key(0x0D, true))
			continue
		}
		units := utf16.Encode([]rune{r})
		if locked && len(units) == 1 {
			// The sign-in screen is more reliable with real key presses.
			v, _, _ := pVkKeyScan.Call(uintptr(units[0]))
			if mods := byte(v >> 8); int16(v) != -1 && mods&^1 == 0 {
				if mods&1 != 0 {
					in = append(in, key(0xA0, false))
				}
				in = append(in, key(uint16(v&0xff), false), key(uint16(v&0xff), true))
				if mods&1 != 0 {
					in = append(in, key(0xA0, true))
				}
				continue
			}
		}
		for _, u := range units {
			in = append(in, unicodeKey(u, false), unicodeKey(u, true))
		}
	}
	return sendInputs(in...)
}

func enablePrivilege(name string) error {
	var t windows.Token
	if err := windows.OpenProcessToken(windows.CurrentProcess(), windows.TOKEN_ADJUST_PRIVILEGES|windows.TOKEN_QUERY, &t); err != nil {
		return err
	}
	defer t.Close()
	var luid windows.LUID
	if err := windows.LookupPrivilegeValue(nil, windows.StringToUTF16Ptr(name), &luid); err != nil {
		return err
	}
	tp := windows.Tokenprivileges{PrivilegeCount: 1}
	tp.Privileges[0] = windows.LUIDAndAttributes{Luid: luid, Attributes: windows.SE_PRIVILEGE_ENABLED}
	return windows.AdjustTokenPrivileges(t, false, &tp, 0, nil, nil)
}

func system32(exe string) string {
	dir, err := windows.GetSystemDirectory()
	if err != nil {
		dir = `C:\Windows\System32`
	}
	return filepath.Join(dir, exe)
}

func hidden(name string, args ...string) *exec.Cmd {
	c := exec.Command(system32(name), args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c
}

func (winScreen) Power(action string) error {
	switch action {
	case "lock":
		if ok, _, _ := pLockWorkStation.Call(); ok != 0 {
			return nil
		}
		if ok, _, err := pWTSDisconnect.Call(0, uintptr(^uint32(0)), 0); ok == 0 {
			return fmt.Errorf("lock: %w", err)
		}
		return nil
	case "sleep":
		if err := enablePrivilege("SeShutdownPrivilege"); err != nil {
			return err
		}
		if ok, _, err := pSetSuspendState.Call(0, 0, 0); ok == 0 {
			return fmt.Errorf("sleep: %w", err)
		}
		return nil
	case "restart":
		return hidden("shutdown.exe", "/r", "/t", "0").Run()
	case "shutdown":
		// A plain /s is a full shutdown, which Wake-on-LAN needs.
		return hidden("shutdown.exe", "/s", "/t", "0").Run()
	}
	return errors.New("unknown action")
}
