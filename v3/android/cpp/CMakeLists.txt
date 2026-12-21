cmake_minimum_required(VERSION 3.18)
project(parkourzero CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(PZ_ROOT ${CMAKE_CURRENT_LIST_DIR}/../..)
if (NOT DEFINED RAYLIB_DIR)
    set(RAYLIB_DIR ${CMAKE_CURRENT_LIST_DIR}/../native/raylib)
endif()

add_library(main SHARED
    ${PZ_ROOT}/src/gfx.cpp
    ${PZ_ROOT}/src/world.cpp
    ${PZ_ROOT}/src/render.cpp
    ${PZ_ROOT}/src/levels.cpp
    ${PZ_ROOT}/src/player.cpp
    ${PZ_ROOT}/src/fx.cpp
    ${PZ_ROOT}/src/audio.cpp
    ${PZ_ROOT}/src/ui.cpp
    ${PZ_ROOT}/src/main.cpp
)

target_include_directories(main PRIVATE ${PZ_ROOT}/src ${RAYLIB_DIR}/include)
target_compile_options(main PRIVATE -O2 -DPLATFORM_ANDROID -DGRAPHICS_API_OPENGL_ES3 -Wno-deprecated-declarations)
target_link_libraries(main
    ${RAYLIB_DIR}/lib/libraylib.a
    android log EGL GLESv3 OpenSLES m dl)
target_link_options(main PRIVATE
    -u ANativeActivity_onCreate
    -Wl,--wrap=fopen
    -Wl,--no-undefined)
