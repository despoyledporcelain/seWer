#version 440
layout(location = 0) in vec4 qt_Vertex;
layout(location = 1) in vec2 qt_MultiTexCoord0;
layout(location = 0) out vec2 qt_TexCoord0;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float bend;
    float breadth;
};

void main() {
    qt_TexCoord0 = qt_MultiTexCoord0;
    vec4 pos = qt_Vertex;
    float h = qt_MultiTexCoord0.y;
    float across = qt_MultiTexCoord0.x - 0.5;
    // Keep the handle attached to the pointer. The middle lags the hand
    // and narrows slightly, then the lower corners catch up independently.
    float arc = 4.0 * h * (1.0 - h);
    float waist = arc * abs(bend);
    pos.x -= arc * bend * (0.055 + 0.024 * h) * breadth;
    pos.x -= across * waist * 0.049 * breadth;
    pos.y += (across * bend * 7.0 - 5.0 * waist) * h;
    gl_Position = qt_Matrix * pos;
}
