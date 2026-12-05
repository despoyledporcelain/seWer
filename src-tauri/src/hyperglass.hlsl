Texture2D desktop : register(t0);
SamplerState linearClamp : register(s0);

cbuffer Glass : register(b0) {
    float2 windowOrigin;
    float2 desktopSize;
    float frost;
    float frameScaleX;
    float frameScaleY;
    float padding;
};

float4 vertex(uint id : SV_VertexID) : SV_Position {
    return float4(id == 1 ? 3 : -1, id == 2 ? -3 : 1, 0, 1);
}

float4 pixel(float4 position : SV_Position) : SV_Target {
    float2 desktopPixel = windowOrigin + position.xy * float2(frameScaleX, frameScaleY);
    if (any(desktopPixel < 0) || any(desktopPixel >= desktopSize)) {
        return 0;
    }

    float2 uv = desktopPixel / desktopSize;
    float lod = max(0, log2(max(frost, 1)) - 1.5);
    float3 color = desktop.SampleLevel(linearClamp, uv, lod).rgb;
    if (frost > 0) {
        float2 offset = frost / desktopSize;
        color *= 0.20;
        color += 0.12 * desktop.SampleLevel(linearClamp, uv + float2(offset.x, 0), lod).rgb;
        color += 0.12 * desktop.SampleLevel(linearClamp, uv - float2(offset.x, 0), lod).rgb;
        color += 0.12 * desktop.SampleLevel(linearClamp, uv + float2(0, offset.y), lod).rgb;
        color += 0.12 * desktop.SampleLevel(linearClamp, uv - float2(0, offset.y), lod).rgb;
        color += 0.08 * desktop.SampleLevel(linearClamp, uv + offset, lod).rgb;
        color += 0.08 * desktop.SampleLevel(linearClamp, uv - offset, lod).rgb;
        color += 0.08 * desktop.SampleLevel(linearClamp, uv + float2(offset.x, -offset.y), lod).rgb;
        color += 0.08 * desktop.SampleLevel(linearClamp, uv + float2(-offset.x, offset.y), lod).rgb;
    }
    return float4(color, 1);
}
