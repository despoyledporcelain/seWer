use std::collections::{HashMap, HashSet};
use std::mem::{offset_of, size_of};

use windows_sys::Win32::Foundation::{
    CloseHandle, ERROR_INSUFFICIENT_BUFFER, INVALID_HANDLE_VALUE, NO_ERROR,
};
use windows_sys::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
};
use windows_sys::Win32::Networking::WinSock::AF_INET;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

pub fn proxy_ports() -> Result<Vec<u16>, &'static str> {
    let owners = happ_process_ids()?;
    if owners.is_empty() {
        return Err("sc_proxy_not_running");
    }

    let first_row = offset_of!(MIB_TCPTABLE_OWNER_PID, table);
    let mut buffer = vec![0u32; 1024];
    for _ in 0..3 {
        let mut bytes = (buffer.len() * size_of::<u32>()) as u32;
        let result = unsafe {
            GetExtendedTcpTable(
                buffer.as_mut_ptr().cast(),
                &mut bytes,
                0,
                u32::from(AF_INET),
                TCP_TABLE_OWNER_PID_LISTENER,
                0,
            )
        };
        if result == ERROR_INSUFFICIENT_BUFFER {
            buffer.resize((bytes as usize).div_ceil(size_of::<u32>()), 0);
            continue;
        }
        if result != NO_ERROR {
            break;
        }
        let length = (buffer.len() * size_of::<u32>()).min(bytes as usize);
        let count = buffer[0] as usize;
        if count > length.saturating_sub(first_row) / size_of::<MIB_TCPROW_OWNER_PID>() {
            break;
        }
        // The API wrote count rows into a u32-aligned buffer. Validate the range above.
        let rows = unsafe {
            let begin = buffer
                .as_ptr()
                .cast::<u8>()
                .add(first_row)
                .cast::<MIB_TCPROW_OWNER_PID>();
            std::slice::from_raw_parts(begin, count)
        };
        let mut ports: Vec<u16> = rows
            .iter()
            .filter_map(|row| {
                let port = u16::from_be(row.dwLocalPort as u16);
                let address = row.dwLocalAddr.to_ne_bytes();
                (port != 0
                    && owners.contains(&row.dwOwningPid)
                    && matches!(address, [0, 0, 0, 0] | [127, 0, 0, 1]))
                .then_some(port)
            })
            .collect();
        ports.sort_unstable();
        ports.dedup();
        return Ok(ports);
    }
    Err("sc_proxy_discovery_failed")
}

fn happ_process_ids() -> Result<HashSet<u32>, &'static str> {
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE {
        return Err("sc_proxy_discovery_failed");
    }
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut children = HashMap::<u32, Vec<u32>>::new();
    let mut roots = Vec::new();
    let mut found = unsafe { Process32FirstW(snapshot, &mut entry) } != 0;
    let started = found;
    while found {
        children
            .entry(entry.th32ParentProcessID)
            .or_default()
            .push(entry.th32ProcessID);
        let length = entry
            .szExeFile
            .iter()
            .position(|&unit| unit == 0)
            .unwrap_or(entry.szExeFile.len());
        let name = String::from_utf16_lossy(&entry.szExeFile[..length]);
        if matches!(
            name.to_ascii_lowercase().as_str(),
            "happ.exe" | "happd.exe" | "happ_windows.exe" | "happ-desktop.exe" | "happ_desktop.exe"
        ) {
            roots.push(entry.th32ProcessID);
        }
        found = unsafe { Process32NextW(snapshot, &mut entry) } != 0;
    }
    unsafe { CloseHandle(snapshot) };
    if !started {
        return Err("sc_proxy_discovery_failed");
    }

    let mut owners = HashSet::new();
    while let Some(pid) = roots.pop() {
        if owners.insert(pid) {
            roots.extend(children.remove(&pid).unwrap_or_default());
        }
    }
    Ok(owners)
}
