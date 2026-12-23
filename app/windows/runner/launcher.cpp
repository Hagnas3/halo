#include <windows.h>

#include <cstdlib>
#include <string>

// Starts HaloApp.exe from the same folder, with the same arguments, and ends.
int APIENTRY wWinMain(_In_ HINSTANCE instance, _In_opt_ HINSTANCE prev,
                      _In_ wchar_t* arguments, _In_ int show_command) {
  std::wstring path(32768, L'\0');
  path.resize(::GetModuleFileNameW(nullptr, path.data(),
                                   static_cast<DWORD>(path.size())));
  path = path.substr(0, path.find_last_of(L'\\') + 1) + L"HaloApp.exe";
  std::wstring command = L"\"" + path + L"\" " + arguments;

  STARTUPINFOW startup{};
  startup.cb = sizeof(startup);
  PROCESS_INFORMATION process{};
  if (!::CreateProcessW(path.c_str(), command.data(), nullptr, nullptr, FALSE,
                        0, nullptr, nullptr, &startup, &process)) {
    ::MessageBoxW(nullptr, L"HaloApp.exe is missing from Halo's folder.",
                  L"Halo", MB_ICONERROR);
    return EXIT_FAILURE;
  }
  ::AllowSetForegroundWindow(process.dwProcessId);
  ::CloseHandle(process.hThread);
  ::CloseHandle(process.hProcess);
  return EXIT_SUCCESS;
}
