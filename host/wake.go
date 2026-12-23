package main

import (
	"net/http"
	"strings"
)

// machine is what matters for turning this PC on over the network.
type machine struct {
	BoardMaker, Board   string
	SystemMaker, System string
	Fast                *bool // Windows Fast Startup, nil when unknown
	Cards               []netCard
}

// netCard is a wired network adapter. nil settings mean the driver doesn't say.
type netCard struct {
	Name     string
	Plugged  bool
	Wake     *bool // "Wake on Magic Packet"
	WakeOff  *bool // "Shutdown Wake-On-Lan", the same for a PC that is off
	Virtual  bool
	External bool // on USB, which is usually without power while the PC is off
}

// check is one thing the PC needs. State is "ok", "todo", or "see" when only
// the user can tell.
type check struct {
	ID    string   `json:"id"`
	State string   `json:"state"`
	Title string   `json:"title"`
	Text  string   `json:"text"`
	Steps []string `json:"steps"`
}

type maker struct {
	name  string
	match []string
	steps []string
	whole bool // sells whole PCs, so the model name says more than the board's
}

const saveBios = "Press F10 and confirm to save. The PC restarts."

// Menu names from the makers' own support pages and manuals. They differ a
// little between models.
var makers = []maker{
	{name: "Gigabyte", match: []string{"gigabyte"}, steps: []string{
		"Restart the PC and keep tapping Delete until the BIOS opens. If you see Easy Mode, press F2 for Advanced Mode.",
		"Open Settings, then Platform Power. On older boards the page is called Power Management or Power.",
		"Set ErP to Disabled.",
		"If you see Wake on LAN or PME Event Wake Up, set it to Enabled.",
		saveBios,
	}},
	{name: "ASUS", match: []string{"asus"}, steps: []string{
		"Restart the PC and keep tapping Delete until the BIOS opens. Laptops use F2. Press F7 for Advanced Mode.",
		"Open Advanced, then APM Configuration.",
		"Set Power On By PCI-E to Enabled.",
		"Set ErP Ready to Disabled.",
		saveBios,
	}},
	{name: "MSI", match: []string{"micro-star", "msi"}, steps: []string{
		"Restart the PC and keep tapping Delete until the BIOS opens. Press F7 for Advanced Mode.",
		"Open Settings, Advanced, then Power Management Setup, and set ErP Ready to Disabled.",
		"Go back to Advanced and open Wake Up Event Setup.",
		"Set Resume By PCI-E Device to Enabled. It can also be called Resume By PCI-E/Networking Device.",
		saveBios,
	}},
	{name: "ASRock", match: []string{"asrock"}, steps: []string{
		"Restart the PC and keep tapping F2 or Delete until the BIOS opens. Press F6 if you see Easy Mode.",
		"Open Advanced, then ACPI Configuration.",
		"Set PCIE Devices Power On to Enabled. Older boards call it PCI Devices Power On or Onboard LAN Power On.",
		"If you see Deep Sleep, set it to Disabled.",
		saveBios,
	}},
	{name: "Biostar", match: []string{"biostar"}, steps: []string{
		"Restart the PC and keep tapping Delete until the BIOS opens.",
		"Open Advanced and set ACPI / PME Wake Up from S5 to Enabled.",
		"Set ErP Control to Disabled.",
		saveBios,
	}},
	{name: "Dell", match: []string{"dell", "alienware"}, whole: true, steps: []string{
		"Restart the PC and keep tapping F2 until the BIOS opens.",
		"Open Power Management, or Power on newer models.",
		"Set Deep Sleep Control to Disabled.",
		"Set Wake on LAN to LAN Only. If it only has a switch, turn it on.",
		"Choose Apply, then Exit. The PC restarts.",
	}},
	{name: "HP", match: []string{"hewlett", "hp"}, whole: true, steps: []string{
		"Restart the PC and keep tapping F10 until the BIOS opens.",
		"Open Advanced, then Built-In Device Options, and set Wake On LAN to Boot to Hard Drive.",
		"Open Advanced, then Power Management Options, and clear S5 Maximum Power Savings.",
		"Save the changes and exit. Some HP home PCs don't have these options and can't be turned on this way.",
	}},
	{name: "Lenovo", match: []string{"lenovo"}, whole: true, steps: []string{
		"Restart the PC and keep tapping F1 until the BIOS opens. Some home models use F2.",
		"Open Power, then Automatic Power On, and set Wake on LAN to Enabled or Automatic.",
		"Open Power, then Enhanced Power Saving Mode, and set it to Disabled.",
		saveBios,
	}},
}

var anyMaker = maker{steps: []string{
	"Restart the PC and keep tapping Delete or F2 until the BIOS opens. The first screen often names the key.",
	"Look on the pages called Power, Power Management, Advanced or APM.",
	"Turn on anything called Wake on LAN, Power On By PCI-E, Resume By PCI-E or PME Wake Up.",
	"Turn off anything called ErP, EuP or Deep Sleep.",
	"Save the changes and exit. The key is usually F10.",
}}

func findMaker(names ...string) maker {
	for _, n := range names {
		n = strings.ToLower(n)
		for _, m := range makers {
			for _, x := range m.match {
				// Short names must be the whole first word: "hp" isn't in "Phpboard".
				if first, _, _ := strings.Cut(n, " "); first == x || (len(x) > 3 && strings.Contains(n, x)) || strings.HasPrefix(first, x+"-") {
					return m
				}
			}
		}
	}
	return anyMaker
}

func off(b *bool) bool { return b != nil && !*b }

// checks turns what is known about the PC into things to do.
func (m machine) checks() []check {
	var out []check

	var card *netCard
	for i, c := range m.Cards {
		if c.Virtual {
			continue
		}
		if card == nil || (c.Plugged && !card.Plugged) || (c.Plugged == card.Plugged && card.External && !c.External) {
			card = &m.Cards[i]
		}
	}
	cable := check{ID: "cable", State: "ok", Title: "Network cable", Text: "This PC is connected by cable."}
	switch {
	case card == nil:
		cable.State, cable.Text = "todo", "Halo found no network cable socket on this PC. Turning on works only over a cable, not over Wi-Fi."
	case !card.Plugged:
		cable.State, cable.Text = "todo", "Turning on works only over a cable, not over Wi-Fi."
		cable.Steps = []string{"Connect this PC to your router with a network cable.", "Choose Check again."}
	case card.External:
		cable.State, cable.Text = "see", "The cable goes into a USB adapter. Most of those lose power when the PC is off, so use the PC's own socket if it has one."
	}
	out = append(out, cable)

	bios := check{ID: "bios", State: "see"}
	mk := findMaker(m.BoardMaker, m.SystemMaker)
	name := strings.TrimSpace(m.Board)
	if mk.whole {
		name = strings.TrimSpace(m.System)
	}
	if mk.name != "" && !strings.HasPrefix(strings.ToLower(name), strings.ToLower(mk.name)) {
		name = strings.TrimSpace(mk.name + " " + name)
	}
	what := "motherboard"
	if mk.whole {
		what = "PC"
	}
	bios.Title = "BIOS"
	switch {
	case mk.name != "":
		bios.Text = "Your " + what + ": " + name + ". Windows can't see these settings, so check them once yourself."
	case name != "":
		bios.Text = "Your motherboard: " + name + ". Halo has no exact steps for it, so these are general. Windows can't see these settings."
	default:
		bios.Text = "Halo couldn't tell which motherboard this is, so these steps are general."
	}
	bios.Steps = mk.steps
	out = append(out, bios)

	fast := check{ID: "fast", Title: "Fast Startup in Windows", State: "ok", Text: "It is off, as it should be."}
	if m.Fast == nil || *m.Fast {
		fast.State, fast.Text = "todo", "It is on. The PC then never shuts down fully, and often can't be turned on over the network."
		if m.Fast == nil {
			fast.State, fast.Text = "see", "Halo couldn't tell if it is off. It should be."
		}
		fast.Steps = []string{
			"Open Control Panel, Hardware and Sound, then Power Options.",
			"Choose \"Choose what the power buttons do\".",
			"Choose \"Change settings that are currently unavailable\".",
			"Clear \"Turn on fast startup\" and choose Save changes.",
		}
	}
	out = append(out, fast)

	if card != nil {
		lan := check{ID: "card", Title: "Network card in Windows", State: "ok", Text: card.Name + " is set to wake the PC."}
		if off(card.Wake) || off(card.WakeOff) || card.Wake == nil {
			lan.State, lan.Text = "todo", card.Name+" isn't set to wake the PC."
			if !off(card.Wake) && !off(card.WakeOff) {
				lan.State, lan.Text = "see", card.Name+" doesn't tell Halo if it may wake the PC."
			}
			lan.Steps = []string{
				"Right-click the Start button and open Device Manager.",
				"Open Network adapters and double-click " + card.Name + ".",
				"On the Advanced tab, set Wake on Magic Packet to Enabled. If you see Shutdown Wake-On-Lan or Enable PME, set those to Enabled too.",
				"On the Power Management tab, tick \"Allow this device to wake the computer\", then choose OK.",
			}
		}
		out = append(out, lan)
	}
	return out
}

func (s *Server) wakeCheck(w http.ResponseWriter, r *http.Request) {
	reply(w, readMachine().checks())
}
