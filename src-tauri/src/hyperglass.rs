//! Live Windows backdrop for the main player. Capture and rendering stay on a
//! dedicated thread. The window is excluded only from our own capture session.
#![allow(unsafe_op_in_unsafe_fn)]

use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::thread::{self, Thread};
use std::time::{Duration, Instant};

use windows::core::{factory, s, Error, IInspectable, Interface, Result, PCSTR};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Graphics::Capture::{
    Direct3D11CaptureFramePool, GraphicsCaptureItem, GraphicsCaptureSession,
};
use windows::Graphics::DirectX::{Direct3D11::IDirect3DDevice, DirectXPixelFormat};
use windows::Security::Authorization::AppCapabilityAccess::{
    AppCapability, AppCapabilityAccessStatus,
};
use windows::Win32::Foundation::{E_FAIL, HWND, POINT, RECT};
use windows::Win32::Graphics::Direct3D::{
    Fxc::D3DCompile, ID3DBlob, ID3DInclude, D3D_DRIVER_TYPE, D3D_DRIVER_TYPE_HARDWARE,
    D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST,
};
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::{Common::*, *};
use windows::Win32::Graphics::Gdi::{
    ClientToScreen, GetMonitorInfoW, MonitorFromWindow, HMONITOR, MONITORINFO,
    MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::System::WinRT::{
    Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess},
    Graphics::Capture::IGraphicsCaptureItemInterop,
    RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED,
};
use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, IsIconic, IsWindow, IsWindowVisible};
use windows::UI::WindowId;
use windows_collections::IIterable;

const STARTING: u8 = 0;
const ACTIVE: u8 = 1;
const FAILED: u8 = 2;
const STOPPED: u8 = 3;
const FRAME_INTERVAL: Duration = Duration::from_millis(50);
const FIRST_FRAME_TIMEOUT: Duration = Duration::from_secs(3);
const MAX_FRAME_EDGE: u32 = 800;
const FRAME_HEADER_SIZE: usize = 8;

// WinRT ABI for session-local exclusion on Windows 11 24H2. The interface
// is absent from windows-rs. ABI definitions from rustyfiles (MIT),
// crates/rf-win/src/glass/wgc.rs. QueryInterface checks availability at runtime.
#[windows::core::interface("bb91f61b-218a-587d-8580-2701a74c0525")]
unsafe trait IDisplayGraphicsCaptureSession: windows::core::IUnknown {
    fn get_iids(
        &self,
        count: *mut u32,
        iids: *mut *mut windows::core::GUID,
    ) -> windows::core::HRESULT;
    fn get_runtime_class_name(&self, name: *mut *mut c_void) -> windows::core::HRESULT;
    fn get_trust_level(&self, level: *mut i32) -> windows::core::HRESULT;
    fn set_window_exclusion_list(
        &self,
        windows: *mut c_void,
        result: *mut u64,
    ) -> windows::core::HRESULT;
}

#[windows::core::interface("71616dc8-fea5-5741-a3d8-591acc39a9ee")]
unsafe trait IDirect3D11CaptureFrame3: windows::core::IUnknown {
    fn get_iids(
        &self,
        count: *mut u32,
        iids: *mut *mut windows::core::GUID,
    ) -> windows::core::HRESULT;
    fn get_runtime_class_name(&self, name: *mut *mut c_void) -> windows::core::HRESULT;
    fn get_trust_level(&self, level: *mut i32) -> windows::core::HRESULT;
    fn configuration_iteration(&self, result: *mut u64) -> windows::core::HRESULT;
}

pub struct Glass {
    status: Arc<AtomicU8>,
    frost: Arc<AtomicU8>,
    frame: Arc<Mutex<Option<Vec<u8>>>>,
    worker: Thread,
}

impl Glass {
    pub fn start(window: &tauri::WebviewWindow, frost: u8) -> Option<Self> {
        if windows_version::OsVersion::current().build < 26100 {
            return None;
        }
        let hwnd = window.hwnd().ok()?.0 as usize;
        let status = Arc::new(AtomicU8::new(STARTING));
        let frost = Arc::new(AtomicU8::new(frost.min(100)));
        let frame = Arc::new(Mutex::new(None));
        let glass_status = Arc::clone(&status);
        let glass_frost = Arc::clone(&frost);
        let glass_frame = Arc::clone(&frame);
        let thread = thread::Builder::new()
            .name("sewer-hyperglass".into())
            .spawn(move || {
                // Finish closing the previous capture session before opening another.
                static RENDERER: Mutex<()> = Mutex::new(());
                let _slot = RENDERER.lock().unwrap_or_else(|e| e.into_inner());
                if glass_status.load(Relaxed) == STOPPED {
                    return;
                }
                if let Err(error) = unsafe {
                    run(
                        HWND(hwnd as *mut c_void),
                        &glass_status,
                        &glass_frost,
                        &glass_frame,
                    )
                } {
                    eprintln!("[hyperglass] {error}");
                    glass_status.store(FAILED, Relaxed);
                }
            })
            .ok()?;
        Some(Self {
            status,
            frost,
            frame,
            worker: thread.thread().clone(),
        })
    }

    pub fn failed(&self) -> bool {
        self.status.load(Relaxed) == FAILED
    }

    pub fn set_frost(&self, frost: u8) {
        let frost = frost.min(100);
        if self.frost.swap(frost, Relaxed) != frost {
            self.worker.unpark();
        }
    }

    pub fn take_frame(&self) -> Vec<u8> {
        self.frame.lock().unwrap().take().unwrap_or_default()
    }
}

impl Drop for Glass {
    fn drop(&mut self) {
        self.status.store(STOPPED, Relaxed);
        self.worker.unpark();
    }
}

struct WinRt;

impl Drop for WinRt {
    fn drop(&mut self) {
        unsafe { RoUninitialize() };
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct WindowArea {
    monitor: HMONITOR,
    origin: (i32, i32),
    size: (u32, u32),
}

unsafe fn window_area(hwnd: HWND) -> Result<Option<WindowArea>> {
    if IsIconic(hwnd).as_bool() || !IsWindowVisible(hwnd).as_bool() {
        return Ok(None);
    }
    let mut rect = RECT::default();
    GetClientRect(hwnd, &mut rect)?;
    let size = (
        (rect.right - rect.left) as u32,
        (rect.bottom - rect.top) as u32,
    );
    if size.0 == 0 || size.1 == 0 {
        return Ok(None);
    }
    let mut origin = POINT::default();
    ClientToScreen(hwnd, &mut origin).ok()?;
    let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
    Ok(Some(WindowArea {
        monitor,
        origin: (origin.x, origin.y),
        size,
    }))
}

unsafe fn run(
    hwnd: HWND,
    status: &AtomicU8,
    frost: &AtomicU8,
    frame: &Mutex<Option<Vec<u8>>>,
) -> Result<()> {
    RoInitialize(RO_INIT_MULTITHREADED)?;
    let _winrt = WinRt;
    let renderer = Renderer::new(D3D_DRIVER_TYPE_HARDWARE)?;
    let mut capture: Option<Capture> = None;
    let mut surface: Option<Surface> = None;
    let mut last_draw = None;
    while status.load(Relaxed) != STOPPED && IsWindow(Some(hwnd)).as_bool() {
        let Some(area) = window_area(hwnd)? else {
            if capture.take().is_some() {
                surface = None;
                last_draw = None;
                *frame.lock().unwrap() = None;
            }
            thread::park_timeout(Duration::from_millis(150));
            continue;
        };
        if capture.as_ref().map(|capture| capture.monitor) != Some(area.monitor) {
            drop(capture.take());
            *frame.lock().unwrap() = None;
            capture = Some(Capture::open(&renderer, area.monitor, hwnd)?);
            surface = None;
            last_draw = None;
        }
        let capture = required(capture.as_mut(), "capture for the current monitor")?;
        let updated = capture.update(&renderer)?;
        let frost = frost.load(Relaxed);
        if capture.has_frame && (updated || last_draw != Some((area, frost))) {
            if frost > 0 && (updated || last_draw.is_none_or(|(_, previous)| previous == 0)) {
                renderer.context.GenerateMips(&capture.view);
            }
            let size = frame_size(area.size);
            if surface.as_ref().map(|surface| surface.size) != Some(size) {
                surface = Some(renderer.surface(size)?);
            }
            let surface = required(surface.as_ref(), "surface for the current size")?;
            let pixels = renderer.draw(surface, &capture.view, capture.bounds, area, frost)?;
            *frame.lock().unwrap() = Some(pixels);
            if status
                .compare_exchange(STARTING, ACTIVE, Relaxed, Relaxed)
                .is_ok()
            {
                eprintln!("[hyperglass] capture ready ({} × {})", size.0, size.1);
            }
            last_draw = Some((area, frost));
        }
        thread::park_timeout(FRAME_INTERVAL);
    }
    Ok(())
}

fn frame_size(size: (u32, u32)) -> (u32, u32) {
    let longest = size.0.max(size.1).max(MAX_FRAME_EDGE);
    let scale = |length| {
        ((u64::from(length) * u64::from(MAX_FRAME_EDGE) / u64::from(longest)) as u32).max(1)
    };
    (scale(size.0), scale(size.1))
}

struct Capture {
    pool: Direct3D11CaptureFramePool,
    session: GraphicsCaptureSession,
    item: GraphicsCaptureItem,
    closed: Arc<AtomicBool>,
    closed_token: Option<i64>,
    monitor: HMONITOR,
    bounds: RECT,
    iteration: u64,
    started: Instant,
    texture: ID3D11Texture2D,
    view: ID3D11ShaderResourceView,
    has_frame: bool,
}

impl Drop for Capture {
    fn drop(&mut self) {
        if let Some(token) = self.closed_token {
            let _ = self.item.RemoveClosed(token);
        }
        let _ = self.session.Close();
        let _ = self.pool.Close();
    }
}

impl Capture {
    unsafe fn open(renderer: &Renderer, monitor: HMONITOR, hwnd: HWND) -> Result<Self> {
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        GetMonitorInfoW(monitor, &mut info).ok()?;
        let interop = factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?;
        let item: GraphicsCaptureItem = interop.CreateForMonitor(monitor)?;
        let size = item.Size()?;
        let bounds = info.rcMonitor;
        if size.Width <= 0
            || size.Height <= 0
            || size.Width != bounds.right - bounds.left
            || size.Height != bounds.bottom - bounds.top
        {
            return Err(Error::new(E_FAIL, "Unexpected capture dimensions"));
        }

        let mut texture = None;
        renderer.device.CreateTexture2D(
            &D3D11_TEXTURE2D_DESC {
                Width: size.Width as u32,
                Height: size.Height as u32,
                MipLevels: 0,
                ArraySize: 1,
                Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC {
                    Count: 1,
                    Quality: 0,
                },
                BindFlags: (D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET).0 as u32,
                MiscFlags: D3D11_RESOURCE_MISC_GENERATE_MIPS.0 as u32,
                ..Default::default()
            },
            None,
            Some(&mut texture),
        )?;
        let texture = required(texture, "capture texture")?;
        let mut view = None;
        renderer
            .device
            .CreateShaderResourceView(&texture, None, Some(&mut view))?;
        let view = required(view, "capture texture view")?;
        let dxgi: IDXGIDevice = renderer.device.cast()?;
        let device: IDirect3DDevice = CreateDirect3D11DeviceFromDXGIDevice(&dxgi)?.cast()?;
        let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
            &device,
            DirectXPixelFormat::B8G8R8A8UIntNormalized,
            2,
            size,
        )?;
        let session = match pool.CreateCaptureSession(&item) {
            Ok(session) => session,
            Err(error) => {
                let _ = pool.Close();
                return Err(error);
            }
        };
        let mut capture = Self {
            pool,
            session,
            item,
            monitor,
            bounds,
            iteration: 0,
            started: Instant::now(),
            closed: Arc::new(AtomicBool::new(false)),
            closed_token: None,
            texture,
            view,
            has_frame: false,
        };
        let exclusion = capture.session.cast::<IDisplayGraphicsCaptureSession>()?;
        let windows: IIterable<WindowId> = vec![WindowId {
            Value: hwnd.0 as usize as u64,
        }]
        .into();
        exclusion
            .set_window_exclusion_list(windows.as_raw(), &mut capture.iteration)
            .ok()?;
        capture.session.SetIsCursorCaptureEnabled(false)?;
        if AppCapability::Create(&windows::core::HSTRING::from(
            "graphicsCaptureWithoutBorder",
        ))
        .and_then(|capability| capability.CheckAccess())
            == Ok(AppCapabilityAccessStatus::Allowed)
        {
            let _ = capture.session.SetIsBorderRequired(false);
        }
        let _ = capture
            .session
            .SetMinUpdateInterval(TimeSpan { Duration: 500_000 });
        let closed = Arc::clone(&capture.closed);
        capture.closed_token = Some(capture.item.Closed(&TypedEventHandler::<
            GraphicsCaptureItem,
            IInspectable,
        >::new(move |_, _| {
            closed.store(true, Relaxed);
            Ok(())
        }))?);
        capture.session.StartCapture()?;
        Ok(capture)
    }

    unsafe fn update(&mut self, renderer: &Renderer) -> Result<bool> {
        if self.closed.load(Relaxed) {
            return Err(Error::new(E_FAIL, "Display capture ended"));
        }
        let mut latest = None;
        for _ in 0..2 {
            let Ok(frame) = self.pool.TryGetNextFrame() else {
                break;
            };
            latest = Some(frame);
        }
        if let Some(frame) = latest {
            let updates = (|| {
                let mut iteration = 0;
                frame
                    .cast::<IDirect3D11CaptureFrame3>()?
                    .configuration_iteration(&mut iteration)
                    .ok()?;
                if iteration < self.iteration {
                    return Ok(false);
                }
                let size = frame.ContentSize()?;
                if size.Width != self.bounds.right - self.bounds.left
                    || size.Height != self.bounds.bottom - self.bounds.top
                {
                    return Err(Error::new(E_FAIL, "Display bounds changed during capture"));
                }
                let source: ID3D11Texture2D = frame
                    .Surface()?
                    .cast::<IDirect3DDxgiInterfaceAccess>()?
                    .GetInterface()?;
                renderer
                    .context
                    .CopySubresourceRegion(&self.texture, 0, 0, 0, 0, &source, 0, None);
                Ok(true)
            })();
            let _ = frame.Close();
            if updates? {
                self.has_frame = true;
                return Ok(true);
            }
        }
        if !self.has_frame && self.started.elapsed() > FIRST_FRAME_TIMEOUT {
            return Err(Error::new(E_FAIL, "No usable capture frame"));
        }
        Ok(false)
    }
}

struct Surface {
    size: (u32, u32),
    buffer: ID3D11Texture2D,
    readback: ID3D11Texture2D,
    target: ID3D11RenderTargetView,
}

struct Renderer {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    vertex: ID3D11VertexShader,
    pixel: ID3D11PixelShader,
    constants: ID3D11Buffer,
    sampler: ID3D11SamplerState,
}

impl Renderer {
    unsafe fn new(driver: D3D_DRIVER_TYPE) -> Result<Self> {
        let mut device = None;
        let mut context = None;
        D3D11CreateDevice(
            None::<&IDXGIAdapter>,
            driver,
            Default::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            None,
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            Some(&mut context),
        )?;
        let device = required(device, "D3D device")?;
        let context = required(context, "D3D context")?;
        let _ = context
            .cast::<ID3D11Multithread>()?
            .SetMultithreadProtected(true);
        let mut vertex = None;
        let vertex_code = compile(s!("vertex"), s!("vs_4_0"))?;
        device.CreateVertexShader(
            blob_bytes(&vertex_code),
            None::<&ID3D11ClassLinkage>,
            Some(&mut vertex),
        )?;
        let mut pixel = None;
        let pixel_code = compile(s!("pixel"), s!("ps_4_0"))?;
        device.CreatePixelShader(
            blob_bytes(&pixel_code),
            None::<&ID3D11ClassLinkage>,
            Some(&mut pixel),
        )?;
        let mut constants = None;
        device.CreateBuffer(
            &D3D11_BUFFER_DESC {
                ByteWidth: 32,
                BindFlags: D3D11_BIND_CONSTANT_BUFFER.0 as u32,
                ..Default::default()
            },
            None,
            Some(&mut constants),
        )?;
        let mut sampler = None;
        device.CreateSamplerState(
            &D3D11_SAMPLER_DESC {
                Filter: D3D11_FILTER_MIN_MAG_MIP_LINEAR,
                AddressU: D3D11_TEXTURE_ADDRESS_CLAMP,
                AddressV: D3D11_TEXTURE_ADDRESS_CLAMP,
                AddressW: D3D11_TEXTURE_ADDRESS_CLAMP,
                MaxAnisotropy: 1,
                ComparisonFunc: D3D11_COMPARISON_NEVER,
                MaxLOD: f32::MAX,
                ..Default::default()
            },
            Some(&mut sampler),
        )?;
        Ok(Self {
            device,
            context,
            vertex: required(vertex, "vertex shader")?,
            pixel: required(pixel, "pixel shader")?,
            constants: required(constants, "shader constants")?,
            sampler: required(sampler, "glass sampler")?,
        })
    }

    unsafe fn surface(&self, size: (u32, u32)) -> Result<Surface> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: size.0,
            Height: size.1,
            MipLevels: 1,
            ArraySize: 1,
            Format: DXGI_FORMAT_R8G8B8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            BindFlags: D3D11_BIND_RENDER_TARGET.0 as u32,
            ..Default::default()
        };
        let mut buffer = None;
        self.device
            .CreateTexture2D(&desc, None, Some(&mut buffer))?;
        let buffer = required(buffer, "glass frame")?;
        let mut readback = None;
        self.device.CreateTexture2D(
            &D3D11_TEXTURE2D_DESC {
                Usage: D3D11_USAGE_STAGING,
                BindFlags: 0,
                CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                ..desc
            },
            None,
            Some(&mut readback),
        )?;
        let mut target = None;
        self.device
            .CreateRenderTargetView(&buffer, None, Some(&mut target))?;
        Ok(Surface {
            size,
            buffer,
            readback: required(readback, "glass frame readback")?,
            target: required(target, "glass render target")?,
        })
    }

    unsafe fn draw(
        &self,
        surface: &Surface,
        desktop: &ID3D11ShaderResourceView,
        bounds: RECT,
        area: WindowArea,
        frost: u8,
    ) -> Result<Vec<u8>> {
        let constants = [
            (area.origin.0 - bounds.left) as f32,
            (area.origin.1 - bounds.top) as f32,
            (bounds.right - bounds.left) as f32,
            (bounds.bottom - bounds.top) as f32,
            0.0032 * f32::from(frost).powi(2),
            area.size.0 as f32 / surface.size.0 as f32,
            area.size.1 as f32 / surface.size.1 as f32,
            0.0,
        ];
        let context = &self.context;
        context.UpdateSubresource(&self.constants, 0, None, constants.as_ptr().cast(), 0, 0);
        context.RSSetViewports(Some(&[D3D11_VIEWPORT {
            Width: surface.size.0 as f32,
            Height: surface.size.1 as f32,
            MaxDepth: 1.0,
            ..Default::default()
        }]));
        context.OMSetRenderTargets(
            Some(&[Some(surface.target.clone())]),
            None::<&ID3D11DepthStencilView>,
        );
        context.IASetPrimitiveTopology(D3D_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        context.VSSetShader(&self.vertex, None);
        context.PSSetShader(&self.pixel, None);
        context.PSSetConstantBuffers(0, Some(&[Some(self.constants.clone())]));
        context.PSSetSamplers(0, Some(&[Some(self.sampler.clone())]));
        context.PSSetShaderResources(0, Some(&[Some(desktop.clone())]));
        context.Draw(3, 0);
        context.PSSetShaderResources(0, Some(&[None]));
        context.OMSetRenderTargets(None, None::<&ID3D11DepthStencilView>);
        context.CopyResource(&surface.readback, &surface.buffer);

        // Tauri sends the cropped RGBA frame as a binary IPC response.
        let (width, height) = surface.size;
        let row_bytes = width as usize * 4;
        let mut bytes = Vec::with_capacity(FRAME_HEADER_SIZE + row_bytes * height as usize);
        bytes.extend_from_slice(&width.to_le_bytes());
        bytes.extend_from_slice(&height.to_le_bytes());
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        context.Map(&surface.readback, 0, D3D11_MAP_READ, 0, Some(&mut mapped))?;
        for row in 0..height as usize {
            let source = mapped
                .pData
                .cast::<u8>()
                .add(row * mapped.RowPitch as usize);
            bytes.extend_from_slice(std::slice::from_raw_parts(source, row_bytes));
        }
        context.Unmap(&surface.readback, 0);
        Ok(bytes)
    }
}

unsafe fn compile(entry: PCSTR, profile: PCSTR) -> Result<ID3DBlob> {
    let source = include_bytes!("hyperglass.hlsl");
    let mut code = None;
    let mut errors = None;
    D3DCompile(
        source.as_ptr().cast(),
        source.len(),
        s!("hyperglass.hlsl"),
        None,
        None::<&ID3DInclude>,
        entry,
        profile,
        0,
        0,
        &mut code,
        Some(&mut errors),
    )
    .map_err(|error| {
        if let Some(errors) = errors {
            return Error::new(
                error.code(),
                String::from_utf8_lossy(blob_bytes(&errors)).trim_end_matches('\0'),
            );
        }
        error
    })?;
    required(code, "compiled glass shader")
}

unsafe fn blob_bytes(blob: &ID3DBlob) -> &[u8] {
    std::slice::from_raw_parts(blob.GetBufferPointer().cast(), blob.GetBufferSize())
}

fn required<T>(value: Option<T>, name: &str) -> Result<T> {
    value.ok_or_else(|| Error::new(E_FAIL, format!("Missing {name}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_WARP;

    #[test]
    fn glass_renders_rgba_pixels_from_the_captured_area() -> Result<()> {
        unsafe {
            let renderer = Renderer::new(D3D_DRIVER_TYPE_WARP)?;
            let pixels: [u8; 16] = [
                255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
            ];
            let mut texture = None;
            renderer.device.CreateTexture2D(
                &D3D11_TEXTURE2D_DESC {
                    Width: 2,
                    Height: 2,
                    MipLevels: 1,
                    ArraySize: 1,
                    Format: DXGI_FORMAT_R8G8B8A8_UNORM,
                    SampleDesc: DXGI_SAMPLE_DESC {
                        Count: 1,
                        Quality: 0,
                    },
                    BindFlags: D3D11_BIND_SHADER_RESOURCE.0 as u32,
                    ..Default::default()
                },
                Some(&D3D11_SUBRESOURCE_DATA {
                    pSysMem: pixels.as_ptr().cast(),
                    SysMemPitch: 8,
                    SysMemSlicePitch: 0,
                }),
                Some(&mut texture),
            )?;
            let texture = required(texture, "test desktop")?;
            let mut desktop = None;
            renderer
                .device
                .CreateShaderResourceView(&texture, None, Some(&mut desktop))?;
            let desktop = required(desktop, "test desktop view")?;
            let surface = renderer.surface((2, 1))?;
            let area = WindowArea {
                monitor: HMONITOR::default(),
                origin: (1, 0),
                size: (2, 1),
            };
            let bounds = RECT {
                right: 2,
                bottom: 2,
                ..Default::default()
            };

            let frame = renderer.draw(&surface, &desktop, bounds, area, 0)?;
            assert_eq!(frame, [2, 0, 0, 0, 1, 0, 0, 0, 0, 255, 0, 255, 0, 0, 0, 0]);
        }
        Ok(())
    }
}
