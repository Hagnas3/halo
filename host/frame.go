package main

import (
	"bytes"
	"image"
	"image/jpeg"
	"runtime"
	"sync"
)

// Shot is one raw capture: BGRA, top-down, tightly packed.
type Shot struct {
	Pix  []byte
	W, H int
}

type Monitor struct {
	X, Y, W, H int
	Primary    bool
}

// scaleToYCbCr shrinks a BGRA image to dw×dh with a small box filter and
// writes 4:2:0 YCbCr, which the JPEG encoder takes without another conversion.
func scaleToYCbCr(s Shot, dst *image.YCbCr) {
	dw, dh := dst.Rect.Dx(), dst.Rect.Dy()
	xs := make([]int, dw+1)
	for x := range xs {
		xs[x] = x * s.W / dw
	}
	workers := runtime.GOMAXPROCS(0)
	if workers > 8 {
		workers = 8
	}
	rowsPer := (dh/2/workers + 1) * 2
	var wg sync.WaitGroup
	for y0 := 0; y0 < dh; y0 += rowsPer {
		wg.Add(1)
		go func(y0, y1 int) {
			defer wg.Done()
			cbSum := make([]int, dst.CStride)
			crSum := make([]int, dst.CStride)
			n := make([]int, dst.CStride)
			for y := y0; y < y1; y++ {
				sy0, sy1 := y*s.H/dh, (y+1)*s.H/dh
				if sy1 <= sy0 {
					sy1 = sy0 + 1
				}
				// Two source rows are enough to keep text readable.
				if sy1 > sy0+2 {
					sy1 = sy0 + 2
				}
				if y&1 == 0 {
					clear(cbSum)
					clear(crSum)
					clear(n)
				}
				out := dst.Y[y*dst.YStride : y*dst.YStride+dw]
				for x := 0; x < dw; x++ {
					sx0, sx1 := xs[x], xs[x+1]
					if sx1 <= sx0 {
						sx1 = sx0 + 1
					}
					var r, g, b, c int
					for sy := sy0; sy < sy1; sy++ {
						i := (sy*s.W + sx0) * 4
						for sx := sx0; sx < sx1; sx++ {
							b += int(s.Pix[i])
							g += int(s.Pix[i+1])
							r += int(s.Pix[i+2])
							c++
							i += 4
						}
					}
					r, g, b = r/c, g/c, b/c
					out[x] = uint8((19595*r + 38470*g + 7471*b + 1<<15) >> 16)
					cx := x >> 1
					cbSum[cx] += (-11056*r - 21712*g + 32768*b) >> 16
					crSum[cx] += (32768*r - 27440*g - 5328*b) >> 16
					n[cx]++
				}
				if y&1 == 1 || y == dh-1 {
					row := (y >> 1) * dst.CStride
					for cx := 0; cx < dst.CStride; cx++ {
						if n[cx] > 0 {
							dst.Cb[row+cx] = clamp8(128 + cbSum[cx]/n[cx])
							dst.Cr[row+cx] = clamp8(128 + crSum[cx]/n[cx])
						}
					}
				}
			}
		}(y0, min(y0+rowsPer, dh))
	}
	wg.Wait()
}

func clamp8(v int) uint8 { return uint8(max(0, min(255, v))) }

// fit returns the encoded size for a source, never larger than the source.
func fit(w, h, maxW int) (int, int) {
	if maxW < 320 {
		maxW = 320
	}
	if w > maxW {
		h = h * maxW / w
		w = maxW
	}
	return max(2, w&^1), max(2, h&^1)
}

type encoder struct {
	img *image.YCbCr
	buf bytes.Buffer
}

func (e *encoder) encode(s Shot, maxW, quality int) ([]byte, int, int, error) {
	w, h := fit(s.W, s.H, maxW)
	if e.img == nil || e.img.Rect.Dx() != w || e.img.Rect.Dy() != h {
		e.img = image.NewYCbCr(image.Rect(0, 0, w, h), image.YCbCrSubsampleRatio420)
	}
	scaleToYCbCr(s, e.img)
	e.buf.Reset()
	err := jpeg.Encode(&e.buf, e.img, &jpeg.Options{Quality: quality})
	return e.buf.Bytes(), w, h, err
}
