"""Put the window of a launched game against the right edge of the work area. No input is sent.

Usage: wolf-place.py <pid> [timeout seconds]
Prints the window's outer rectangle (physical pixels) and the work area as JSON.
WOLF first shows a small "起動中です" window with no client area; wait for the real one.
"""
import ctypes
import ctypes.wintypes as W
import json
import sys
import time

user32 = ctypes.WinDLL('user32', use_last_error=True)
try:
    user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))   # per monitor v2: physical pixels
except Exception:
    pass
user32.GetWindowThreadProcessId.argtypes = [W.HWND, ctypes.POINTER(W.DWORD)]
user32.IsWindowVisible.argtypes = [W.HWND]
user32.GetWindowTextLengthW.argtypes = [W.HWND]
user32.GetWindowTextW.argtypes = [W.HWND, W.LPWSTR, ctypes.c_int]
user32.GetWindowRect.argtypes = [W.HWND, ctypes.POINTER(W.RECT)]
user32.GetClientRect.argtypes = [W.HWND, ctypes.POINTER(W.RECT)]
user32.SetWindowPos.argtypes = [W.HWND, W.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint]
user32.SystemParametersInfoW.argtypes = [ctypes.c_uint, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint]
SWP_NOSIZE, SWP_NOZORDER, SWP_NOACTIVATE = 0x1, 0x4, 0x10


def windows(pid):
    found = []

    @ctypes.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)
    def visit(hwnd, _):
        owner = W.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value == pid and user32.IsWindowVisible(hwnd):
            client = W.RECT()
            user32.GetClientRect(hwnd, ctypes.byref(client))
            title = ctypes.create_unicode_buffer(user32.GetWindowTextLengthW(hwnd) + 1)
            user32.GetWindowTextW(hwnd, title, len(title))
            if client.right >= 320 and client.bottom >= 240:
                found.append((int(hwnd), title.value, client.right, client.bottom))
        return True
    user32.EnumWindows(visit, 0)
    return found


def main():
    pid = int(sys.argv[1])
    limit = float(sys.argv[2]) if len(sys.argv) > 2 else 15
    end = time.time() + limit
    while True:
        found = windows(pid)
        if len(found) == 1 or time.time() > end:
            break
        time.sleep(0.2)
    if len(found) != 1:
        print(json.dumps({'error': 'ゲームの表示窓を一つに特定できません', 'found': len(found)}, ensure_ascii=False))
        return 0
    hwnd, title, cw, ch = found[0]
    work = W.RECT()
    user32.SystemParametersInfoW(0x30, 0, ctypes.byref(work), 0)
    r = W.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    w, h = r.right - r.left, r.bottom - r.top
    x, y = work.right - w, work.top
    user32.SetWindowPos(hwnd, None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    print(json.dumps({'hwnd': hwnd, 'title': title, 'client': [cw, ch],
                      'rect': [r.left, r.top, r.right - r.left, r.bottom - r.top],
                      'work': [work.left, work.top, work.right - work.left, work.bottom - work.top]},
                     ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
