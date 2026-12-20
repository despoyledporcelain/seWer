#pragma once
#include <WebView2.h>
#include <wrl/client.h>
#include <functional>
#include <utility>

namespace WebViewCallbacks {
using Microsoft::WRL::ComPtr;
template<typename Interface,typename... Args>
class Handler final : public Interface {
public:
    explicit Handler(std::function<void(Args...)> callback) : callback(std::move(callback)) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void **result) override {
        *result=nullptr;
        if (id!=__uuidof(Interface) && id!=__uuidof(IUnknown)) return E_NOINTERFACE;
        *result=static_cast<Interface *>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references); }
    ULONG STDMETHODCALLTYPE Release() override {
        const auto remaining=InterlockedDecrement(&references);
        if (!remaining) delete this;
        return remaining;
    }
    HRESULT STDMETHODCALLTYPE Invoke(Args... args) override {
        callback(args...);
        return S_OK;
    }
private:
    LONG references=1;
    std::function<void(Args...)> callback;
};

template<typename Interface,typename... Args,typename F>
ComPtr<Interface> handler(F &&callback) {
    ComPtr<Interface> result;
    result.Attach(new Handler<Interface,Args...>(std::forward<F>(callback)));
    return result;
}
}
