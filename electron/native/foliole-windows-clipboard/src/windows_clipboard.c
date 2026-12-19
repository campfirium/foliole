#include <node_api.h>
#include <windows.h>
#include <shellapi.h>

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

static bool key_is_down(int key) {
  return (GetAsyncKeyState(key) & 0x8000) != 0;
}

static bool any_key_is_down(int first, int last) {
  for (int key = first; key <= last; key += 1) {
    if (key_is_down(key)) return true;
  }
  return false;
}

/* Modifiers, plus every key range that can auto-repeat into the source app. */
static bool trigger_keys_are_down(void) {
  if (key_is_down(VK_SHIFT) || key_is_down(VK_CONTROL) || key_is_down(VK_MENU)
      || key_is_down(VK_LWIN) || key_is_down(VK_RWIN)) {
    return true;
  }
  return key_is_down(VK_BACK) || key_is_down(VK_TAB) || key_is_down(VK_RETURN)
    || any_key_is_down(VK_SPACE, 'Z')
    || any_key_is_down(VK_NUMPAD0, VK_F24)
    || any_key_is_down(VK_OEM_1, VK_OEM_3)
    || any_key_is_down(VK_OEM_4, VK_OEM_8)
    || key_is_down(VK_OEM_102);
}

static INPUT key_input(WORD key, DWORD flags) {
  INPUT input;
  ZeroMemory(&input, sizeof(input));
  input.type = INPUT_KEYBOARD;
  input.ki.wVk = key;
  input.ki.wScan = (WORD)MapVirtualKeyW(key, MAPVK_VK_TO_VSC);
  input.ki.dwFlags = flags;
  return input;
}

static napi_value trigger_keys_down(napi_env env, napi_callback_info info) {
  napi_value result = NULL;
  (void)info;
  napi_get_boolean(env, trigger_keys_are_down(), &result);
  return result;
}

static napi_value send_copy(napi_env env, napi_callback_info info) {
  INPUT inputs[4];
  const UINT count = (UINT)(sizeof(inputs) / sizeof(inputs[0]));
  napi_value result = NULL;
  (void)info;
  inputs[0] = key_input(VK_CONTROL, 0);
  inputs[1] = key_input('C', 0);
  inputs[2] = key_input('C', KEYEVENTF_KEYUP);
  inputs[3] = key_input(VK_CONTROL, KEYEVENTF_KEYUP);
  const UINT sent = SendInput(count, inputs, sizeof(INPUT));
  if (sent != count) {
    char message[96];
    const DWORD error = GetLastError();
    /* Never leave Ctrl or C held when Windows accepted only part of the sequence. */
    const UINT release = sent == 2 ? 2 : 3;
    if (sent > 0) SendInput(count - release, &inputs[release], sizeof(INPUT));
    snprintf(message, sizeof(message), "SendInput accepted %u of %u events (error %lu)",
      sent, count, (unsigned long)error);
    napi_throw_error(env, "windows_clipboard_send_failed", message);
    return NULL;
  }
  napi_get_undefined(env, &result);
  return result;
}

/* Windows bumps this on every clipboard write, even when the content is the same. */
static napi_value clipboard_sequence_number(napi_env env, napi_callback_info info) {
  napi_value result = NULL;
  (void)info;
  napi_create_uint32(env, GetClipboardSequenceNumber(), &result);
  return result;
}

/* Returns false once Node-API has failed, so the caller stops using env. */
static bool append_dropped_file(napi_env env, napi_value list, HDROP drop, UINT index) {
  const UINT length = DragQueryFileW(drop, index, NULL, 0);
  uint32_t position = 0;
  napi_value path = NULL;
  wchar_t *buffer = length > 0 ? malloc(((size_t)length + 1) * sizeof(wchar_t)) : NULL;
  bool usable = true;
  if (buffer == NULL) return true;
  if (DragQueryFileW(drop, index, buffer, length + 1) == length) {
    usable = napi_create_string_utf16(env, (const char16_t *)buffer, length, &path) == napi_ok
      && napi_get_array_length(env, list, &position) == napi_ok
      && napi_set_element(env, list, position, path) == napi_ok;
  }
  free(buffer);
  return usable;
}

static napi_value read_file_drop_list(napi_env env, napi_callback_info info) {
  napi_value list = NULL;
  bool usable = true;
  (void)info;
  if (napi_create_array(env, &list) != napi_ok) return NULL;
  if (!IsClipboardFormatAvailable(CF_HDROP)) return list;
  if (!OpenClipboard(NULL)) {
    napi_throw_error(env, "windows_clipboard_open_failed", "Another app is holding the clipboard");
    return NULL;
  }
  /* The clipboard owns this handle; it must not be released here. */
  const HDROP drop = (HDROP)GetClipboardData(CF_HDROP);
  if (drop != NULL) {
    const UINT count = DragQueryFileW(drop, 0xFFFFFFFF, NULL, 0);
    for (UINT index = 0; usable && index < count; index += 1) {
      usable = append_dropped_file(env, list, drop, index);
    }
  }
  CloseClipboard();
  return usable ? list : NULL;
}

static napi_value initialize(napi_env env, napi_value exports) {
  const napi_property_descriptor properties[] = {
    { "clipboardSequenceNumber", NULL, clipboard_sequence_number, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readFileDropList", NULL, read_file_drop_list, NULL, NULL, NULL, napi_enumerable, NULL },
    { "sendCopy", NULL, send_copy, NULL, NULL, NULL, napi_enumerable, NULL },
    { "triggerKeysDown", NULL, trigger_keys_down, NULL, NULL, NULL, napi_enumerable, NULL }
  };
  if (napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties) != napi_ok) {
    napi_throw_error(env, "windows_clipboard_init_failed", "Could not export the Windows clipboard functions");
    return NULL;
  }
  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, initialize)
