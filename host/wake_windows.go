package main

import (
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

func regText(k registry.Key, name string) string {
	s, _, _ := k.GetStringValue(name)
	return strings.TrimSpace(s)
}

func regFlag(k registry.Key, name string) *bool {
	n, _, err := k.GetIntegerValue(name)
	if err != nil {
		return nil
	}
	on := n != 0
	return &on
}

// driverFlag reads a network driver's setting, which is stored as text.
func driverFlag(k registry.Key, name string) *bool {
	s, _, err := k.GetStringValue(name)
	if err != nil {
		return regFlag(k, name)
	}
	on := strings.TrimSpace(s) != "0"
	return &on
}

func readMachine() machine {
	var m machine
	if k, err := registry.OpenKey(registry.LOCAL_MACHINE, `HARDWARE\DESCRIPTION\System\BIOS`, registry.QUERY_VALUE); err == nil {
		m.BoardMaker, m.Board = regText(k, "BaseBoardManufacturer"), regText(k, "BaseBoardProduct")
		m.SystemMaker, m.System = regText(k, "SystemManufacturer"), regText(k, "SystemProductName")
		k.Close()
	}
	if k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SYSTEM\CurrentControlSet\Control\Session Manager\Power`, registry.QUERY_VALUE); err == nil {
		m.Fast = regFlag(k, "HiberbootEnabled")
		k.Close()
	}
	// Fast Startup needs hibernation.
	if k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SYSTEM\CurrentControlSet\Control\Power`, registry.QUERY_VALUE); err == nil {
		if h := regFlag(k, "HibernateEnabled"); off(h) {
			m.Fast = h
		}
		k.Close()
	}
	m.Cards = wiredCards()
	return m
}

func wiredCards() []netCard {
	size := uint32(32 << 10)
	var buf []byte
	for range 4 {
		buf = make([]byte, size)
		err := windows.GetAdaptersAddresses(windows.AF_UNSPEC, windows.GAA_FLAG_INCLUDE_ALL_INTERFACES, 0, (*windows.IpAdapterAddresses)(unsafe.Pointer(&buf[0])), &size)
		if err == nil {
			break
		}
		if err != windows.ERROR_BUFFER_OVERFLOW {
			return nil
		}
		buf = nil
	}
	if buf == nil {
		return nil
	}
	drivers := netDrivers()
	var out []netCard
	for a := (*windows.IpAdapterAddresses)(unsafe.Pointer(&buf[0])); a != nil; a = a.Next {
		d, ok := drivers[strings.ToLower(windows.BytePtrToString(a.AdapterName))]
		if !ok || a.IfType != windows.IF_TYPE_ETHERNET_CSMACD || a.PhysicalAddressLength != 6 {
			continue
		}
		d.Name = windows.UTF16PtrToString(a.Description)
		d.Plugged = a.OperStatus == windows.IfOperStatusUp
		if !d.Virtual {
			out = append(out, d)
		}
	}
	return out
}

// netDrivers reads the settings of every network driver, by adapter ID.
func netDrivers() map[string]netCard {
	const class = `SYSTEM\CurrentControlSet\Control\Class\{4d36e972-e325-11ce-bfc1-08002be10318}`
	out := map[string]netCard{}
	root, err := registry.OpenKey(registry.LOCAL_MACHINE, class, registry.ENUMERATE_SUB_KEYS)
	if err != nil {
		return out
	}
	defer root.Close()
	names, _ := root.ReadSubKeyNames(-1)
	for _, n := range names {
		k, err := registry.OpenKey(registry.LOCAL_MACHINE, class+`\`+n, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		id := regText(k, "NetCfgInstanceId")
		device := strings.ToUpper(regText(k, "DeviceInstanceID"))
		if device == "" {
			device = strings.ToUpper(regText(k, "MatchingDeviceId"))
		}
		if id != "" {
			out[strings.ToLower(id)] = netCard{
				Wake:     driverFlag(k, "*WakeOnMagicPacket"),
				WakeOff:  driverFlag(k, "S5WakeOnLan"),
				External: strings.HasPrefix(device, "USB"),
				Virtual:  !strings.HasPrefix(device, "USB") && !strings.HasPrefix(device, "PCI"),
			}
		}
		k.Close()
	}
	return out
}
