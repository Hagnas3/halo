package main

import (
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const title = "Gravelight"

var (
	user32      = windows.NewLazySystemDLL("user32.dll")
	dpiAware    = user32.NewProc("SetProcessDpiAwarenessContext")
	findWindow  = user32.NewProc("FindWindowW")
	foreground  = user32.NewProc("SetForegroundWindow")
	allowFront  = user32.NewProc("AllowSetForegroundWindow")
	showWindow  = user32.NewProc("ShowWindow")
	isIconic    = user32.NewProc("IsIconic")
	getStyle    = user32.NewProc("GetWindowLongPtrW")
	setStyle    = user32.NewProc("SetWindowLongPtrW")
	getPlace    = user32.NewProc("GetWindowPlacement")
	setPlace    = user32.NewProc("SetWindowPlacement")
	setPos      = user32.NewProc("SetWindowPos")
	monitorFrom = user32.NewProc("MonitorFromWindow")
	monitorInfo = user32.NewProc("GetMonitorInfoW")
)

type rect struct{ left, top, right, bottom int32 }

func tell(text string) {
	log.Print(text)
	if os.Getenv("GRAVELIGHT_HOME") != "" {
		return // a test machine, where nobody closes a message
	}
	t, _ := windows.UTF16PtrFromString(text)
	c, _ := windows.UTF16PtrFromString(title)
	windows.MessageBox(0, t, c, windows.MB_OK|windows.MB_ICONERROR)
}

// window shows the game until it is closed.
func window(url, dir string, check bool) error {
	runtime.LockOSThread() // a window belongs to the thread that made it
	name, _ := windows.UTF16PtrFromString(title)
	if !check {
		// Two games at once would overwrite each other's save, so show the first.
		_, err := windows.CreateMutex(nil, false, name)
		if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
			if h, _, _ := findWindow.Call(0, uintptr(unsafe.Pointer(name))); h != 0 {
				if min, _, _ := isIconic.Call(h); min != 0 {
					showWindow.Call(h, windows.SW_RESTORE)
				}
				foreground.Call(h)
			}
			return nil
		}
	}
	if dpiAware.Find() == nil {
		dpiAware.Call(^uintptr(3)) // sharp on every monitor
	}
	// The loader is written out and loaded the usual way. The library would
	// otherwise load it from memory, which some antivirus programs distrust.
	if dll := filepath.Join(dir, "bin"); os.MkdirAll(dll, 0o700) == nil {
		f := filepath.Join(dll, "WebView2Loader.dll")
		if st, err := os.Stat(f); err != nil || st.Size() != int64(len(webviewloader.WebView2Loader)) {
			if err := os.WriteFile(f, webviewloader.WebView2Loader, 0o600); err != nil {
				log.Print(err)
			}
		}
		if err := windows.SetDllDirectory(dll); err != nil {
			log.Print(err)
		}
	}
	version, err := webviewloader.GetInstalledVersion()
	log.Printf("WebView2 %q %v", version, err)
	if err != nil || version == "" {
		if check {
			return errors.New("WebView2 is missing")
		}
		return browser(url, dir)
	}
	args := "--autoplay-policy=no-user-gesture-required --force_high_performance_gpu"
	if check {
		args += " --enable-unsafe-swiftshader" // test machines have no graphics card
	}
	os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", args)
	os.Setenv("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF05070A")
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:      filepath.Join(dir, "window"),
		AutoFocus:     true,
		WindowOptions: webview2.WindowOptions{Title: title, Width: 1280, Height: 760, IconId: 1, Center: true},
	})
	if w == nil {
		if check {
			return errors.New("the window did not open")
		}
		return browser(url, dir)
	}
	hwnd := uintptr(w.Window())
	w.SetSize(960, 600, webview2.HintMin)
	full := fullscreen{hwnd: hwnd}
	if err := w.Bind("gravelightFullscreen", full.toggle); err != nil {
		return err
	}
	ready := ""
	if check {
		w.Bind("gravelightReady", func(s string) {
			ready = s
			full.toggle()
			full.toggle()
			w.Terminate()
		})
		time.AfterFunc(90*time.Second, func() { w.Dispatch(w.Terminate) })
	} else {
		showWindow.Call(hwnd, windows.SW_SHOWMAXIMIZED)
	}
	w.Navigate(url)
	w.Run()
	if check {
		if ready == "" {
			return errors.New("the game did not start in 90 seconds")
		}
		log.Print("The game runs: ", ready)
		return nil
	}
	time.Sleep(700 * time.Millisecond) // the page saves once more as it closes
	return nil
}

// fullscreen switches a window between full screen and how it was before.
type fullscreen struct {
	hwnd, style uintptr
	place       struct {
		length, flags, show uint32
		min, max            [2]int32
		normal              rect
	}
	on bool
}

func (f *fullscreen) toggle() {
	const (
		gwlStyle     = ^uintptr(15) // -16
		overlapped   = 0x00CF0000
		frameChanged = 0x0020 | 0x0200 // SWP_FRAMECHANGED | SWP_NOOWNERZORDER
		keep         = 0x0001 | 0x0002 | 0x0004
	)
	if f.on {
		setStyle.Call(f.hwnd, gwlStyle, f.style)
		setPlace.Call(f.hwnd, uintptr(unsafe.Pointer(&f.place)))
		setPos.Call(f.hwnd, 0, 0, 0, 0, 0, frameChanged|keep)
		f.on = false
		return
	}
	f.style, _, _ = getStyle.Call(f.hwnd, gwlStyle)
	f.place.length = uint32(unsafe.Sizeof(f.place))
	getPlace.Call(f.hwnd, uintptr(unsafe.Pointer(&f.place)))
	m, _, _ := monitorFrom.Call(f.hwnd, 2)
	info := struct {
		size          uint32
		monitor, work rect
		flags         uint32
	}{}
	info.size = uint32(unsafe.Sizeof(info))
	if ok, _, _ := monitorInfo.Call(m, uintptr(unsafe.Pointer(&info))); ok == 0 {
		return
	}
	r := info.monitor
	setStyle.Call(f.hwnd, gwlStyle, f.style&^overlapped)
	setPos.Call(f.hwnd, 0, uintptr(r.left), uintptr(r.top), uintptr(r.right-r.left), uintptr(r.bottom-r.top), frameChanged)
	f.on = true
}

// browser is for PCs without WebView2: the game opens in a window of Edge, or
// else as a page in the browser the PC uses.
func browser(url, dir string) error {
	for _, root := range []registry.Key{registry.LOCAL_MACHINE, registry.CURRENT_USER} {
		k, err := registry.OpenKey(root, `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe`, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		exe, _, err := k.GetStringValue("")
		k.Close()
		if err == nil && exec.Command(exe, "--app="+url, "--user-data-dir="+filepath.Join(dir, "edge"), "--no-first-run", "--start-maximized").Start() == nil {
			return wait()
		}
	}
	u, _ := windows.UTF16PtrFromString(url)
	if err := windows.ShellExecute(0, nil, u, nil, nil, windows.SW_SHOWNORMAL); err != nil {
		return fmt.Errorf("Gravelight could not open a window. Install Microsoft Edge WebView2, then try again. (%w)", err)
	}
	return wait()
}

// wait returns when the page has been silent for a while. Browsers slow hidden
// pages down, so it is a long while.
func wait() error {
	seen.Store(time.Now().Unix())
	for time.Now().Unix()-seen.Load() < 180 {
		time.Sleep(5 * time.Second)
	}
	return nil
}
