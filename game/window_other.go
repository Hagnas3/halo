//go:build !windows

package main

import (
	"errors"
	"fmt"
	"os"
)

func tell(text string) { fmt.Fprintln(os.Stderr, text) }

func window(string, string, bool) error {
	return errors.New("the game window is for Windows; use -dev web and open the address in a browser")
}

func handover(bool) (bool, error) { return false, nil }

func clean() error { return nil }

func uninstall() error { return errors.New("the game is only installed on Windows") }
