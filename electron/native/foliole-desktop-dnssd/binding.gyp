{
  "targets": [
    {
      "target_name": "foliole_desktop_dnssd",
      "sources": ["src/addon.cc"],
      "include_dirs": ["<!@(node -p \"require('node-addon-api').include\")"],
      "defines": ["NAPI_CPP_EXCEPTIONS", "NAPI_VERSION=8", "NODE_API_SWALLOW_UNTHROWABLE_EXCEPTIONS"],
      "cflags_cc!": ["-fno-exceptions"],
      "conditions": [
        ["OS=='linux'", {
          "sources": [
            "src/linux_operation.cc",
            "src/linux_service.cc",
            "src/linux_browse.cc",
            "src/linux_registration.cc",
            "src/linux_resolve.cc"
          ],
          "cflags_cc": ["-std=c++20"],
          "libraries": ["-lavahi-client", "-lavahi-common"]
        }],
        ["OS=='mac'", {
          "sources": ["src/macos_backend.cc", "src/macos_resolve.cc"],
          "xcode_settings": {
            "CLANG_CXX_LANGUAGE_STANDARD": "c++20",
            "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
            "MACOSX_DEPLOYMENT_TARGET": "12.0"
          }
        }],
        ["OS=='win'", {
          "sources": [
            "src/windows_backend.cc",
            "src/windows_registration.cc",
            "src/windows_resolve.cc",
            "src/windows_service_codec.cc"
          ],
          "variables": { "win_delay_load_hook": "true" },
          "defines": ["UNICODE", "_UNICODE"],
          "libraries": ["dnsapi.lib", "ws2_32.lib"],
          "msvs_settings": {
            "VCCLCompilerTool": {
              "AdditionalOptions": ["/std:c++20", "/EHsc"]
            }
          }
        }]
      ]
    }
  ]
}
