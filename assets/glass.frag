#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float radiusPx;
    float frost;
    float insetPane;
    float compactPane;
    float hyper;
    float strength;
    vec2 dimensions;
    vec2 pointerPos;
    vec4 base;
    vec4 lightTone;
    vec4 bounceTone;
};

vec4 coat(vec4 under, vec3 tint, float opacity) {
    return mix(under, vec4(tint, 1.0), opacity);
}

float spot(vec2 v) { return exp2(-dot(v, v)); }

void main() {
    vec2 uv = qt_TexCoord0;
    vec2 p = uv * dimensions;
    vec2 center = p - dimensions * .5;
    float r = min(radiusPx, min(dimensions.x, dimensions.y) * .5);
    vec2 q = abs(center) - dimensions * .5 + r;
    vec2 corner = max(q, vec2(0.0));
    float arc = length(corner);
    float inside = r - arc - min(max(q.x, q.y), 0.0);
    float aa = max(fwidth(inside), .18);
    float coverage = smoothstep(-.5 * aa, .5 * aa, inside);
    float depth = max(inside, 0.0);
    vec2 axis = q.x > q.y ? vec2(1,0) : vec2(0,1);
    vec2 normal = sign(center) * (arc > .001 ? corner / max(arc, .001) : axis);

    float haze = frost * (1.30 - .30 * frost);
    float film = haze * mix(.49, .14, insetPane);
    vec3 pearl = mix(vec3(.408), lightTone.rgb, .08);
    vec4 result = coat(base, pearl, film);
    float windowLight = clamp(base.a + haze, 0., 1.);
    float face = mix(windowLight, 1., insetPane);
    vec3 cool = lightTone.rgb;
    vec3 warm = bounceTone.rgb;

    // Keep controls legible on a bright desktop without boxing in the artwork.
    float ends = smoothstep(.16, .48, abs(uv.y - .5));
    result = coat(result, vec3(.026),
                  (1.0 - insetPane) * base.a * (.09 + .24 * ends));

    // The light pools move out towards the corners as the diffusion decreases.
    float falloff = mix(1.0, .73, haze);
    float upper = spot((uv - vec2(.09, -.12)) * vec2(1.86, 3.18) * falloff);
    float lower = spot((uv - vec2(1.07, .96)) * vec2(2.4, 3.56) * falloff);
    float tint = mix(.038, .074, insetPane) + .022 * hyper;
    result = coat(result, cool, face * (upper * tint + .011 * insetPane));
    result = coat(result, warm, face * (lower * tint * .71 + .007 * haze));

    // Two softbox reflections on the same curved lip. Fade to a hairline
    // between highlights so the glass does not look outlined.
    float incidence = dot(normal, vec2(-.52, -.854));
    float key = max(incidence, 0.);
    float bounce = max(-incidence, 0.);
    float nearEdge = exp2(-depth * mix(.33, .71, compactPane));
    float rim = 1.0 - smoothstep(.44, .64 + aa, depth);
    float shine = spot((uv - vec2(.17, .01)) * vec2(4.0, 7.0));
    float echo = spot((uv - vec2(.82, 1.03)) * vec2(3.9, 6.0));
    float specular = .062 + key * (.155 + .26 * shine) +
                     bounce * (.05 + .215 * echo);
    float concentration = (key * key + bounce * bounce) * .5;
    float focus = exp2(-abs(depth - 2.25) * 1.15);
    float lip = nearEdge * (.016 + .068 * (shine + echo) + .055 * concentration);
    float lens = 1.0 - .41 * compactPane - .17 * haze;
    float glow = (rim * specular + lip + focus * .034 * concentration) * lens;
    vec3 reflection = mix(warm, cool, .5 + .5 * incidence);
    result = coat(result, mix(reflection, vec3(1), .39 * rim), glow);
    result = coat(result, mix(cool, warm, key), focus * .042 * (shine + echo) * lens);

    if (strength > .001) {
        float hit = strength * spot((p - pointerPos) / vec2(126., 108.));
        result = coat(result, cool, hit * (.026 + rim * .32 + nearEdge * .105));
    }
    // Static, screen-density grain. The unpainted centre stays truly clear at 0/0.
    vec2 pixel = floor(p / max(fwidth(p),vec2(.1)));
    float grain = fract(52.982 * fract(dot(pixel, vec2(.06711056, .00583715)))) - .5;
    result.rgb += grain * (.034 * haze + .004 * face) * mix(1., .48, insetPane);
    fragColor = vec4(clamp(result.rgb, vec3(0.), vec3(result.a)), result.a) * (coverage * qt_Opacity);
}
