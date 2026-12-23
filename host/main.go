// halo-host lets a paired phone see and control this PC.
package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/signal"
	"path/filepath"
)

const usage = `Usage: halo-host <command>

  install     install and start in the background (asks for permission)
  uninstall   stop and remove
  pair        print the pairing code (keep it secret)
  run         run in this window, without installing`

func main() {
	if err := command(); err != nil {
		if len(os.Args) < 2 || os.Args[1] != "files" {
			log.Print(err)
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func logToFile() {
	p := filepath.Join(dataDir(), "host.log")
	if st, err := os.Stat(p); err == nil && st.Size() > 1<<20 {
		os.Remove(p)
	}
	if f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		log.SetOutput(f)
	}
}

func command() error {
	cmd := ""
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	switch cmd {
	case "install":
		return install()
	case "uninstall":
		return uninstall()
	case "service":
		logToFile()
		return runService()
	case "agent", "run":
		if cmd == "agent" {
			logToFile()
		}
		cfg, err := loadConfig(dataDir())
		if err != nil {
			return err
		}
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
		defer stop()
		log.Print("listening on port ", cfg.Port)
		return newServer(cfg, newScreen()).listen(ctx)
	case "files": // started by the agent, see files.go
		return filesCommand(os.Args[2:], os.Stdin, os.Stdout)
	case "pair":
		cfg, err := loadConfig(dataDir())
		if err != nil {
			return err
		}
		fmt.Println(cfg.pairing())
		return nil
	}
	fmt.Println(usage)
	return nil
}
