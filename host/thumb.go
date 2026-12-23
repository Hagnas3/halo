package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"io"
	"os"

	"golang.org/x/image/draw"

	_ "golang.org/x/image/bmp"
	_ "golang.org/x/image/webp"
)

const (
	thumbSide = 320
	maxPixels = 120_000_000 // a larger picture would take too much memory
)

// thumbnail makes a small, upright JPEG of a picture.
func thumbnail(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	c, _, err := image.DecodeConfig(f)
	if err != nil || c.Width < 1 || c.Height < 1 || c.Width > maxPixels/c.Height {
		return nil, errors.New("There is no small picture of this.")
	}
	turn := orientation(f)
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	src, _, err := image.Decode(f)
	if err != nil {
		return nil, err
	}
	w, h := c.Width, c.Height
	if m := max(w, h); m > thumbSide {
		w, h = max(w*thumbSide/m, 1), max(h*thumbSide/m, 1)
	}
	small := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(small, small.Bounds(), image.White, image.Point{}, draw.Src) // behind see-through parts
	draw.ApproxBiLinear.Scale(small, small.Bounds(), src, src.Bounds(), draw.Over, nil)
	var out bytes.Buffer
	err = jpeg.Encode(&out, upright(small, turn), &jpeg.Options{Quality: 82})
	return out.Bytes(), err
}

// orientation reads from a JPEG how the camera was held, 1 to 8.
func orientation(f io.ReadSeeker) int {
	b := make([]byte, 128<<10)
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return 1
	}
	n, _ := io.ReadFull(f, b)
	b = b[:n]
	if !bytes.HasPrefix(b, []byte{0xff, 0xd8}) {
		return 1
	}
	for b = b[2:]; len(b) > 4 && b[0] == 0xff && b[1] != 0xda; {
		size := 2 + int(binary.BigEndian.Uint16(b[2:]))
		if size > len(b) {
			break
		}
		if t, ok := bytes.CutPrefix(b[4:size], []byte("Exif\x00\x00")); ok && b[1] == 0xe1 && len(t) > 8 {
			var o binary.ByteOrder = binary.BigEndian
			if t[0] == 'I' {
				o = binary.LittleEndian
			}
			at := int64(o.Uint32(t[4:]))
			if at+2 > int64(len(t)) {
				return 1
			}
			t, count := t[at+2:], int(o.Uint16(t[at:]))
			for ; count > 0 && len(t) >= 12; count, t = count-1, t[12:] {
				if o.Uint16(t) == 0x0112 {
					if v := int(o.Uint16(t[8:])); v >= 1 && v <= 8 {
						return v
					}
				}
			}
			return 1
		}
		b = b[size:]
	}
	return 1
}

func upright(src *image.RGBA, turn int) image.Image {
	if turn < 2 {
		return src
	}
	w, h := src.Rect.Dx(), src.Rect.Dy()
	dw, dh := w, h
	if turn > 4 {
		dw, dh = h, w
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := range h {
		for x := range w {
			var i, j int
			switch turn {
			case 2:
				i, j = w-1-x, y
			case 3:
				i, j = w-1-x, h-1-y
			case 4:
				i, j = x, h-1-y
			case 5:
				i, j = y, x
			case 6:
				i, j = h-1-y, x
			case 7:
				i, j = h-1-y, w-1-x
			case 8:
				i, j = y, w-1-x
			}
			dst.SetRGBA(i, j, src.RGBAAt(x, y))
		}
	}
	return dst
}
