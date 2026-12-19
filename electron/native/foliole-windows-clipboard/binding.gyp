{
  "targets": [
    {
      "target_name": "foliole_windows_clipboard",
      "sources": ["src/windows_clipboard.c"],
      "defines": ["NAPI_VERSION=8", "UNICODE", "_UNICODE"],
      "libraries": ["shell32.lib", "user32.lib"]
    }
  ]
}
