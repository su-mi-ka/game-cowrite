"""Return the visible window belonging to a launched game process. No input is sent."""
import ctypes
import ctypes.wintypes as W
import json
import sys

user32 = ctypes.WinDLL('user32', use_last_error=True)
user32.GetWindowThreadProcessId.argtypes = [W.HWND, ctypes.POINTER(W.DWORD)]
user32.IsWindowVisible.argtypes = [W.HWND]
user32.GetWindowTextLengthW.argtypes = [W.HWND]
user32.GetWindowTextW.argtypes = [W.HWND, W.LPWSTR, ctypes.c_int]
windows = []
pid = int(sys.argv[1])
@ctypes.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)
def visit(hwnd, _):
    owner = W.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
    if owner.value == pid and user32.IsWindowVisible(hwnd):
        title = ctypes.create_unicode_buffer(user32.GetWindowTextLengthW(hwnd) + 1)
        user32.GetWindowTextW(hwnd, title, len(title))
        windows.append({'hwnd': int(hwnd), 'title': title.value})
    return True
user32.EnumWindows(visit, 0)
print(json.dumps(windows, ensure_ascii=False))
