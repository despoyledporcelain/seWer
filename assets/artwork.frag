#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec4 tone;
    float strength;
};
layout(binding = 1) uniform sampler2D source;

void main() {
    vec4 pixel = texture(source, qt_TexCoord0);
    const vec3 weights = vec3(0.30, 0.59, 0.11);
    float light = dot(pixel.rgb, weights);
    // Work in premultiplied RGB. Neutral tones have zero chroma, leaving only light.
    vec3 chroma = (tone.rgb - dot(tone.rgb, weights)) * pixel.a;
    float down = -min(chroma.r, min(chroma.g, chroma.b));
    float up = max(chroma.r, max(chroma.g, chroma.b));
    float scale = 1.0;
    if (down > light) scale = light / down;
    if (up > pixel.a - light && up > 0.0) scale = max(0.0, pixel.a - light) / up;
    vec3 tinted = vec3(light) + chroma * scale;
    fragColor = vec4(mix(pixel.rgb, tinted, strength), pixel.a) * qt_Opacity;
}
