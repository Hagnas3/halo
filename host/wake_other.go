//go:build !windows

package main

// readMachine stands in for a PC while working on the app without Windows.
func readMachine() machine {
	on := true
	return machine{BoardMaker: "ASUSTeK COMPUTER INC.", Board: "PRIME B650-PLUS", Fast: &on, Cards: []netCard{{Name: "Realtek PCIe GbE Family Controller", Plugged: true, Wake: &on, WakeOff: &on}}}
}
