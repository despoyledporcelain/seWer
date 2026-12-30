#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 dimensions;
    vec4 wordBox;
    vec4 tone;
    vec4 secondary;
    float em;
    float energy;
    float blurRadius;
    float attack;
    float glow;
    float direction;
    float sweep;
    float glint;
    float lineHeightPx;
};
layout(binding = 1) uniform sampler2D source;

float ink(vec2 p) {
    return texture(source, p / dimensions).a;
}

float crossBlur(vec2 p, vec2 d) {
    vec2 other = vec2(-d.y, d.x);
    return 0.25 * (ink(p + d) + ink(p - d) + ink(p + other) + ink(p - other));
}

void main() {
    vec2 uv = qt_TexCoord0;
    vec2 p = uv * dimensions;
    vec3 pearl = mix(tone.rgb, secondary.rgb, smoothstep(0.0, 1.0, uv.x));
    vec3 quiet = vec3(0.82, 0.83, 0.89);
    float lit = sweep < -1.5 ? 0.0 : 1.0;
    float crest = 0.0;
    float wake = 0.0;
    float lift = 0.0;
    float haze = 0.0;
    if (sweep >= 0.0) {
        // Unroll a word that spans more than one visual row. Previous rows
        // stay illuminated, even when the new row starts further to the left.
        float h = max(1.0, lineHeightPx);
        float rows = max(0.0, floor((wordBox.w - wordBox.y) / h - 0.5));
        float row = floor((p.y - wordBox.y) / h);
        float extent = max(em * 0.2, direction * (wordBox.z - wordBox.x) + rows * dimensions.x);
        float x = direction * (p.x - wordBox.x) + row * dimensions.x;
        // Tighten the penumbra at word boundaries. A new onset must never
        // paint back over the final letters of the preceding word.
        float front = extent * sweep;
        float feather = max(0.01, min(em * 0.32, min(front, extent - front)));
        float delta = (x - front) / em;
        float inRow = step(0.0, row) * step(row, rows);
        float sung = 1.0 - smoothstep(-feather, feather, x - front);
        lit = mix(1.0 - step(0.0, row), sung, inRow);
        float pulse = sin(3.141593 * sweep);
        float within = smoothstep(-0.2 * em, 0.12 * em, x)
                     * (1.0 - smoothstep(extent - 0.12 * em, extent + 0.2 * em, x));
        crest = exp(-delta * delta * 3.2) * inRow * pulse;
        wake = exp(-1.6 * (delta + 0.64) * (delta + 0.64)) * inRow * pulse;
        float localY = fract((p.y - wordBox.y) / h);
        // Taper at row boundaries so neighboring baselines never shear.
        float envelope = smoothstep(0.0, 0.16, localY) * (1.0 - smoothstep(0.84, 1.0, localY));
        lift = within * inRow * pulse * envelope * mix(0.082, 0.032, glow);
        haze = exp(-delta * delta * 0.65 - pow(abs(localY - 0.52) * 3.2, 2.0)) * inRow * pulse;
    } else if (glint > 0.0 && glint < 1.0) {
        float u = direction * (uv.x - 0.5) + 0.5;
        float d = (u + 0.075 * (uv.y - 0.5) - mix(-0.2, 1.2, glint)) * 8.0;
        crest = exp(-d * d);
        wake = exp(-0.42 * (d + 1.4) * (d + 1.4));
    }

    p.y += em * lift * energy;
    float alpha = ink(p);
    if (blurRadius > 0.02) {
        float r = max(0.6, blurRadius);
        float blurred = 0.42 * alpha + 0.36 * crossBlur(p, vec2(r, 0.0))
                      + 0.22 * crossBlur(p, vec2(0.84, 0.84) * r);
        alpha = mix(alpha, blurred, smoothstep(0.0, 0.85, blurRadius));
    }
    vec3 trail = mix(pearl, vec3(1.0), 0.90);
    trail = mix(trail, pearl, 0.40 * wake);
    vec3 future = mix(quiet, pearl, 0.26) * 0.78;
    vec3 color = mix(quiet, mix(future, trail, lit), energy);
    color = mix(color, vec3(1.0), crest * energy);
    float bloom = 0.0;
    if (energy > 0.01 && glow > 0.0) {
        float nearLight = crossBlur(p, vec2(0.057, 0.025) * em);
        float midLight = crossBlur(p, vec2(0.10, -0.10) * em);
        float farLight = crossBlur(p, vec2(0.24, 0.048) * em)
                       + crossBlur(p, vec2(0.145, 0.26) * em);
        float halo = 0.38 * nearLight + 0.23 * midLight + 0.085 * farLight;
        bloom = energy * (halo * (0.06 + 0.32 * lit + 0.86 * crest + 0.34 * wake + 0.28 * attack)
                        + 0.10 * haze);
    }
    // Composite behind the glyphs in premultiplied alpha, including on glass.
    float veil = min(bloom, 0.88) * (1.0 - alpha);
    fragColor = vec4(color * alpha + pearl * veil, alpha + veil) * qt_Opacity;
}
