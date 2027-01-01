cmake_minimum_required(VERSION 3.24)
project(SeWerNative
    VERSION 1.3.7
    LANGUAGES CXX
)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_AUTOGEN_PARALLEL 1)
find_package(Qt6 6.8 REQUIRED COMPONENTS Core Gui Sql Widgets Quick QuickControls2 Multimedia Network WebSockets Concurrent Test ShaderTools)
qt_standard_project_setup(REQUIRES 6.8)

# Qt 6.8.3 for Windows ships the FFmpeg 7.1 runtime. Link its DLLs
# directly on MinGW to keep the Qt plugins and native decoder on one ABI.
set(DEPS_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/.tools" CACHE PATH "Native SDK folder")
set(FFMPEG_ROOT "${DEPS_ROOT}/ffmpeg-7.1" CACHE PATH "FFmpeg 7.1 public headers")
set(WEBVIEW2_ROOT "${DEPS_ROOT}/webview2")
if(NOT EXISTS "${WEBVIEW2_ROOT}/build/native/include/WebView2.h" OR
   NOT EXISTS "${WEBVIEW2_ROOT}/build/native/x64/WebView2Loader.dll")
    message(FATAL_ERROR "Run scripts/setup.ps1 to install the WebView2 SDK")
endif()
if(NOT MINGW OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
    message(FATAL_ERROR "Use the Windows x64 MinGW kit described in README.md")
endif()
get_target_property(qt_core Qt6::Core IMPORTED_LOCATION_RELEASE)
get_filename_component(qt_bin "${qt_core}" DIRECTORY)
# VERSION in the upstream source archive shadows C++ <version> on Windows.
foreach(component libavformat libavcodec libavutil libswresample)
    file(COPY "${FFMPEG_ROOT}/${component}"
        DESTINATION "${CMAKE_CURRENT_BINARY_DIR}"
        FILES_MATCHING PATTERN "*.h"
    )
endforeach()
file(CONFIGURE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/libavutil/avconfig.h"
    CONTENT "#pragma once\n#define AV_HAVE_BIGENDIAN 0\n#define AV_HAVE_FAST_UNALIGNED 1\n")
set(SOUNDSTRETCH OFF CACHE BOOL "" FORCE)
set(OPENMP OFF CACHE BOOL "" FORCE)
set(CMAKE_POLICY_VERSION_MINIMUM 3.5)
add_subdirectory("${DEPS_ROOT}/soundtouch" soundtouch EXCLUDE_FROM_ALL)
set_target_properties(SoundTouch PROPERTIES AUTOMOC OFF AUTOUIC OFF)

qt_add_library(sewer_core STATIC
    src/track.cpp
    src/searchtext.cpp
    src/media.cpp
    src/hls.cpp
    src/effects.cpp
    src/audio.cpp
    src/profile.cpp
    src/shellicon.cpp
    src/recap.cpp
    src/lyrics.cpp
    src/geniussync.cpp
    src/lyricsquery.cpp
    src/cloud.cpp
    src/feed.cpp
    src/happ.cpp
    src/soundcloudlogin.cpp
    src/account.cpp
    src/party.cpp
    src/discord.cpp
    src/dotavictory.cpp
    src/dotagsi.cpp
    src/dotasteam.cpp
    src/player.cpp
    src/updater.cpp
    src/catalog.cpp
    src/likes.cpp
    src/playlisteditor.cpp
    src/spotifyarchive.cpp
    src/spotifyaccount.cpp
    src/spotifyimport.cpp
    src/artists.cpp
    src/playback.cpp
    src/appearance.cpp
    src/waveform.cpp
)
target_include_directories(sewer_core
    PUBLIC src
    PRIVATE "${CMAKE_CURRENT_BINARY_DIR}"
)
target_include_directories(sewer_core SYSTEM PRIVATE "${WEBVIEW2_ROOT}/build/native/include")
target_link_libraries(sewer_core
    PUBLIC Qt6::Gui Qt6::Multimedia Qt6::Network Qt6::WebSockets Qt6::Concurrent
    PRIVATE Qt6::Widgets Qt6::Sql SoundTouch z shell32 uuid ole32 crypt32 iphlpapi ws2_32 bcrypt
        "${qt_bin}/avformat-61.dll"
        "${qt_bin}/avcodec-61.dll"
        "${qt_bin}/avutil-59.dll"
        "${qt_bin}/swresample-5.dll"
)
target_compile_options(sewer_core PRIVATE -Wall -Wextra)

set(qml_files
    ui/AboutPane.qml
    ui/Action.qml
    ui/ButtonMotion.qml
    ui/ActionHint.qml
    ui/AppearanceSettings.qml
    ui/Art.qml
    ui/BrowserPane.qml
    ui/SourceHeader.qml
    ui/CollectionBar.qml
    ui/CommandPalette.qml
    ui/CommandCatalog.qml
    ui/PlaylistLike.qml
    ui/CoverFlight.qml
    ui/DownloadDialog.qml
    ui/DiscordSettings.qml
    ui/DotaSettings.qml
    ui/VictoryCard.qml
    ui/VictoryScene.qml
    ui/DotaMiniPlayer.qml
    ui/DesktopIsland.qml
    ui/IslandControls.qml
    ui/IslandMeter.qml
    ui/PinnedTrack.qml
    ui/SearchHeader.qml
    ui/SearchPlaylistCard.qml
    ui/SearchTabs.qml
    ui/SearchField.qml
    ui/ArtistHeader.qml
    ui/ResultRow.qml
    ui/TrackWarmup.qml
    ui/LoadingRows.qml
    ui/Choice.qml
    ui/ColorField.qml
    ui/EditorTracks.qml
    ui/EffectsPane.qml
    ui/EmptyState.qml
    ui/PanelSwitch.qml
    ui/PanelWave.qml
    ui/EqualizerGraph.qml
    ui/SoundStage.qml
    ui/Field.qml
    ui/GlassSurface.qml
    ui/PopupSurface.qml
    ui/HistoryStrip.qml
    ui/HistoryRecap.qml
    ui/HistoryChart.qml
    ui/RecapCard.qml
    ui/RecapDialog.qml
    ui/LabelText.qml
    ui/LibraryGrid.qml
    ui/WelcomePane.qml
    ui/LibraryCard.qml
    ui/LibrarySettings.qml
    ui/SpotifyDialog.qml
    ui/SoundCloudVerification.qml
    ui/SpotifyMatches.qml
    ui/SpotifyCandidates.qml
    ui/LiquidScrollBar.qml
    ui/LiquidSelection.qml
    ui/LyricsPane.qml
    ui/FullLyrics.qml
    ui/LyricFind.qml
    ui/FullVisualizer.qml
    ui/LyricInk.qml
    ui/LyricsSettings.qml
    ui/Main.qml
    ui/ProfileAvatar.qml
    ui/FeedPane.qml
    ui/FeedCard.qml
    ui/FeedIcon.qml
    ui/Glyph.qml
    ui/IconGlass.qml
    ui/GlassSymbol.qml
    ui/FeedWaveform.qml
    ui/Overlays.qml
    ui/PanelGrip.qml
    ui/PanelWindow.qml
    ui/PlaybackMeter.qml
    ui/PlaybackSettings.qml
    ui/FadePreview.qml
    ui/PlayerPane.qml
    ui/QueueCurrent.qml
    ui/PlaylistsPane.qml
    ui/ListEditor.qml
    ui/Rail.qml
    ui/RoomPane.qml
    ui/RoomQueue.qml
    ui/SettingButton.qml
    ui/SettingChoice.qml
    ui/SettingGroup.qml
    ui/SettingRail.qml
    ui/SettingsCatalog.qml
    ui/SettingsPane.qml
    ui/SettingsSidebar.qml
    ui/SettingsStars.qml
    ui/SwitchRow.qml
    ui/SystemSettings.qml
    ui/ThemeBar.qml
    ui/ThemeDialog.qml
    ui/ThemeLibrary.qml
    ui/ThemePreview.qml
    ui/ThemePresets.qml
    ui/SavedThemes.qml
    ui/Timeline.qml
    ui/LevelMeter.qml
    ui/TopBar.qml
    ui/TrackListView.qml
    ui/TrackMotion.qml
    ui/TrackRow.qml
    ui/TrackStrip.qml
    ui/Transport.qml
    ui/Ui.qml
    ui/VisualizerState.qml
    ui/VisualSurface.qml
    ui/VisualFallback.qml
    ui/VisualPicker.qml
    ui/FoldDock.qml
    ui/DockMotion.qml
    ui/BrandStar.qml
    ui/WindowActions.qml
    ui/WindowPresets.qml
    ui/WindowBackdrop.qml
    ui/Workspace.qml
    ui/LaunchLogo.qml
    ui/WelcomeSky.qml
)
foreach(file IN LISTS qml_files)
    get_filename_component(name "${file}" NAME)
    set_source_files_properties("${file}" PROPERTIES QT_RESOURCE_ALIAS "${name}")
endforeach()
set_source_files_properties(ui/Ui.qml PROPERTIES QT_QML_SINGLETON_TYPE TRUE)
qt_add_library(sewer_ui STATIC)
qt_add_qml_module(sewer_ui
    URI SeWer
    OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/SeWer"
    CLASS_NAME SeWerPlugin
    DEPENDENCIES QtQuick
    NO_CACHEGEN
    SOURCES
        src/qmltypes.h
        src/islandwindow.h
        src/dotaui.h src/dotaui.cpp
        src/recapexport.h src/recapexport.cpp
        src/graphics.h
        src/graphics.cpp src/glyph.cpp
        src/visualdynamics.h
        src/visualdynamics.cpp
    QML_FILES
        ${qml_files}
)
qt_add_shaders(sewer_ui "glass_shader"
    PREFIX "/sewer"
    BATCHABLE
    FILES assets/glass.frag assets/arrival.frag assets/dock.vert assets/artwork.frag
          assets/lyricink.frag assets/panelwave.frag assets/visualizer.frag assets/glyphglass.frag
)
file(GLOB icons CONFIGURE_DEPENDS assets/*.png assets/appicons/*.png)
list(APPEND icons assets/fonts/nunito-black.ttf)
list(APPEND icons assets/fonts/nunito.ttf assets/fonts/inter.ttf assets/fonts/comfortaa.ttf assets/fonts/ibmplexsans.ttf assets/fonts/rubik.ttf)
qt_add_resources(sewer_ui "sewer_art"
    PREFIX "/sewer"
    BASE "${CMAKE_CURRENT_SOURCE_DIR}"
    FILES ${icons} assets/archive.json assets/motion-icons.json
)
target_include_directories(sewer_ui PRIVATE src)
target_link_libraries(sewer_ui
    PUBLIC sewer_core Qt6::Quick Qt6::QuickControls2
)
qt_add_executable(sewer_app WIN32 src/main.cpp src/mediakeys.cpp assets/app.rc)
set_property(SOURCE assets/app.rc APPEND PROPERTY OBJECT_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/assets/icon.ico")
configure_file("${WEBVIEW2_ROOT}/build/native/x64/WebView2Loader.dll" WebView2Loader.dll COPYONLY)
set_target_properties(sewer_app PROPERTIES OUTPUT_NAME seWer)
target_include_directories(sewer_app PRIVATE assets)
target_compile_definitions(sewer_app PRIVATE SEWER_VERSION="${PROJECT_VERSION}")
target_link_libraries(sewer_app
    PRIVATE sewer_ui sewer_uiplugin Qt6::Widgets dwmapi runtimeobject
)

include(CTest)
if(BUILD_TESTING)
    qt_add_executable(core_tests tests/core_tests.cpp)
    target_link_libraries(core_tests PRIVATE sewer_core Qt6::Test)
    add_test(NAME core COMMAND core_tests)
    add_test(NAME qml_components COMMAND "${qt_bin}/qmltestrunner.exe"
        -input "${CMAKE_CURRENT_SOURCE_DIR}/tests" -o -,txt)
    qt_add_executable(ui_smoke tests/ui_smoke.cpp)
    target_link_libraries(ui_smoke PRIVATE sewer_ui sewer_uiplugin Qt6::Widgets Qt6::Test dwmapi)
    add_test(NAME ui_smoke COMMAND ui_smoke)
    add_test(NAME cover_theme COMMAND ui_smoke --theme)
    add_test(NAME welcome COMMAND ui_smoke --welcome)
    add_test(NAME navigation COMMAND ui_smoke --navigation)
    add_test(NAME playlist_editor COMMAND ui_smoke --editor)
    set_tests_properties(playlist_editor PROPERTIES RUN_SERIAL TRUE
        ENVIRONMENT "QT_FORCE_STDERR_LOGGING=1;QT_QPA_PLATFORM=offscreen;QT_QUICK_BACKEND=software")
    add_test(NAME history_recap COMMAND ui_smoke --recap)
    add_test(NAME dota_victory COMMAND ui_smoke --victory)
    add_test(NAME commands COMMAND ui_smoke --commands)
    add_test(NAME spotify_ui COMMAND ui_smoke --spotify)
    add_test(NAME visualizer COMMAND ui_smoke --visualizer)
    # Keep animation timing checks isolated from audio and network stress tests.
    set_tests_properties(ui_smoke cover_theme welcome navigation history_recap dota_victory commands spotify_ui visualizer qml_components PROPERTIES RUN_SERIAL TRUE)
    set_tests_properties(core ui_smoke cover_theme welcome navigation history_recap dota_victory commands spotify_ui visualizer qml_components PROPERTIES
        ENVIRONMENT "QT_FORCE_STDERR_LOGGING=1;QT_QPA_PLATFORM=offscreen;QT_QUICK_BACKEND=software")
    qt_add_executable(audio_soak tests/soak.cpp)
    target_link_libraries(audio_soak PRIVATE sewer_core)
    add_test(NAME audio_transitions COMMAND audio_soak 24)
    set_tests_properties(audio_transitions PROPERTIES RUN_SERIAL TRUE TIMEOUT 60)
    add_executable(hls_check EXCLUDE_FROM_ALL tests/hls_check.cpp src/media.cpp src/hls.cpp)
    target_compile_definitions(hls_check PRIVATE SEWER_LOOPBACK_BENCH)
    target_include_directories(hls_check PRIVATE "${CMAKE_CURRENT_BINARY_DIR}")
    target_link_libraries(hls_check PRIVATE sewer_core)
    set(bench_sdk "${CMAKE_CURRENT_SOURCE_DIR}/out/audio-bench")
    if(EXISTS "${bench_sdk}/x64/bass.dll")
        add_executable(audio_bench EXCLUDE_FROM_ALL tests/audio_bench.cpp src/media.cpp src/hls.cpp)
        target_compile_definitions(audio_bench PRIVATE SEWER_LOOPBACK_BENCH)
        target_include_directories(audio_bench PRIVATE "${bench_sdk}/c" "${CMAKE_CURRENT_BINARY_DIR}")
        target_link_libraries(audio_bench PRIVATE sewer_core "${bench_sdk}/x64/bass.dll")
    endif()
endif()

# Local preview only. Never included in portable builds.
add_executable(sewer_dev EXCLUDE_FROM_ALL src/dev.cpp)
target_compile_definitions(sewer_dev PRIVATE SEWER_VERSION="${PROJECT_VERSION}")
set_target_properties(sewer_dev PROPERTIES OUTPUT_NAME sewer_dev_build)
target_link_libraries(sewer_dev PRIVATE sewer_ui sewer_uiplugin Qt6::Widgets dwmapi)
