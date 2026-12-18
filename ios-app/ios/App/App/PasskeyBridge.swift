import UIKit
import WebKit
import AuthenticationServices

/// Вход по Face ID (ключ доступа, passkey) внутри приложения.
///
/// Сайт входит по Face ID через стандартный navigator.credentials (WebAuthn). Внутри приложения
/// мы подменяем этот вызов: окно Face ID открывает сама iOS через AuthenticationServices.
/// Ключи те же, что в Safari: они лежат в «Паролях» (связке ключей iCloud) и привязаны к yadro-dnevnik.ru,
/// поэтому ключ, созданный в Safari, работает в приложении и наоборот. Сервер ничего не замечает:
/// ответ устройства тот же, origin в нём — https://yadro-dnevnik.ru.
///
/// Условия, без которых iOS не откроет окно:
/// - у приложения есть право webcredentials:yadro-dnevnik.ru (App.entitlements);
/// - на сайте лежит /.well-known/apple-app-site-association с Team ID и ru.yadroed.app.
///
/// Мостик работает только для страниц самого yadro-dnevnik.ru (главное окно): чужой сайт, открытый
/// в приложении, не может попросить ключ Ядра.
final class PasskeyBridge: NSObject, WKScriptMessageHandlerWithReply {

    static let handlerName = "yadroPasskey"
    static let relyingParty = "yadro-dnevnik.ru"

    private weak var webView: WKWebView?
    private var pending: PasskeyRequest?

    private init(webView: WKWebView) {
        self.webView = webView
        super.init()
    }

    /// Подключить мостик к WebView. На iOS 15 ключи доступа в приложениях ещё не работают —
    /// там мостик не ставится, и сайт ведёт себя как раньше.
    static func install(in webView: WKWebView) {
        guard #available(iOS 16.0, *) else { return }
        let bridge = PasskeyBridge(webView: webView)
        let controller = webView.configuration.userContentController
        controller.addScriptMessageHandler(bridge, contentWorld: .page, name: handlerName)
        controller.addUserScript(WKUserScript(source: script,
                                              injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
    }

    // MARK: - Запрос из страницы

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard #available(iOS 16.0, *) else {
            replyHandler(Self.failure("NotSupportedError", "Face ID в приложении работает с iOS 16. Войдите через MAX."), nil)
            return
        }
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame,
              origin.protocol == "https",
              origin.host == Self.relyingParty else {
            replyHandler(Self.failure("SecurityError", "Ключ доступа работает только на сайте yadro-dnevnik.ru"), nil)
            return
        }
        guard let body = message.body as? [String: Any],
              let kind = body["kind"] as? String,
              let challenge = Self.bytes(body["challenge"]) else {
            replyHandler(Self.failure("TypeError", "Не получилось начать. Попробуйте ещё раз"), nil)
            return
        }
        if let rp = body["rpId"] as? String, !rp.isEmpty, rp != Self.relyingParty {
            replyHandler(Self.failure("SecurityError", "Ключ доступа работает только на сайте yadro-dnevnik.ru"), nil)
            return
        }
        if pending != nil {
            replyHandler(Self.failure("NotAllowedError", "Окно подтверждения уже открыто"), nil)
            return
        }

        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: Self.relyingParty)
        let request: ASAuthorizationRequest
        switch kind {
        case "create":
            guard let userID = Self.bytes(body["userId"]) else {
                replyHandler(Self.failure("TypeError", "Не получилось начать. Попробуйте ещё раз"), nil)
                return
            }
            let name = (body["userName"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Ядро"
            let r = provider.createCredentialRegistrationRequest(challenge: challenge, name: name, userID: userID)
            if let display = body["displayName"] as? String, !display.isEmpty {
                r.displayName = display
            }
            r.userVerificationPreference = .preferred
            if #available(iOS 17.4, *) {
                r.excludedCredentials = Self.idList(body["exclude"]).map {
                    ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0)
                }
            }
            request = r
        case "get":
            let r = provider.createCredentialAssertionRequest(challenge: challenge)
            r.allowedCredentials = Self.idList(body["allow"]).map {
                ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0)
            }
            r.userVerificationPreference = .preferred
            request = r
        default:
            replyHandler(Self.failure("TypeError", "Неизвестный запрос"), nil)
            return
        }

        let job = PasskeyRequest(window: webView?.window) { [weak self] result in
            self?.pending = nil
            replyHandler(result, nil)
        }
        pending = job
        job.start(request)
    }

    // MARK: - Помощники

    static func failure(_ name: String, _ text: String) -> [String: Any] {
        return ["error": name, "message": text]
    }

    /// base64url (как шлёт сайт) → байты.
    static func bytes(_ value: Any?) -> Data? {
        guard var s = value as? String else { return nil }
        s = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while s.count % 4 != 0 { s += "=" }
        return Data(base64Encoded: s)
    }

    static func idList(_ value: Any?) -> [Data] {
        return (value as? [Any] ?? []).compactMap { bytes($0) }.filter { !$0.isEmpty }
    }

    static func base64url(_ data: Data) -> String {
        return data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// Подмена navigator.credentials на странице. Ставится до скриптов сайта, поэтому сайт сразу видит,
    /// что ключи доступа есть, и по кнопке «Войти по Face ID» уходит сюда.
    /// window.yadroAppPasskey = true — знак для сайта, что он в приложении, где Face ID работает.
    private static let script = """
    (function () {
      var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.yadroPasskey;
      if (!h || window.yadroAppPasskey) return;
      function enc(x) {
        if (!x) return '';
        var a = x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(x.buffer, x.byteOffset || 0, x.byteLength);
        var s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
        return btoa(s).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
      }
      function dec(s) {
        s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
        var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
        return a.buffer;
      }
      function fail(name, text) {
        var e; try { e = new DOMException(text || '', name); } catch (x) { e = new Error(text || ''); }
        try { if (e.name !== name) Object.defineProperty(e, 'name', { value: name }); } catch (x) {}
        return e;
      }
      function wrap(r) {
        var resp = { clientDataJSON: dec(r.clientDataJSON) };
        if (r.attestationObject) {
          resp.attestationObject = dec(r.attestationObject);
          resp.getTransports = function () { return ['internal', 'hybrid']; };
        } else {
          resp.authenticatorData = dec(r.authenticatorData);
          resp.signature = dec(r.signature);
          resp.userHandle = r.userHandle ? dec(r.userHandle) : null;
        }
        return { id: r.id, rawId: dec(r.id), type: 'public-key', authenticatorAttachment: 'platform',
                 response: resp, getClientExtensionResults: function () { return {}; } };
      }
      function ask(kind, pk) {
        var m = { kind: kind, challenge: enc(pk.challenge) };
        if (kind === 'create') {
          m.rpId = (pk.rp && pk.rp.id) || '';
          m.userId = enc(pk.user && pk.user.id);
          m.userName = (pk.user && pk.user.name) || '';
          m.displayName = (pk.user && pk.user.displayName) || '';
          m.exclude = (pk.excludeCredentials || []).map(function (c) { return enc(c.id); });
        } else {
          m.rpId = pk.rpId || '';
          m.allow = (pk.allowCredentials || []).map(function (c) { return enc(c.id); });
        }
        return h.postMessage(m).then(function (r) {
          if (!r || r.error) throw fail((r && r.error) || 'NotAllowedError', r && r.message);
          return wrap(r);
        });
      }
      var C = navigator.credentials, oc = C && C.create && C.create.bind(C), og = C && C.get && C.get.bind(C);
      var api = {
        create: function (o) { try { return o && o.publicKey ? ask('create', o.publicKey) : oc ? oc(o) : Promise.reject(fail('NotSupportedError')); } catch (e) { return Promise.reject(e); } },
        get: function (o) { try { return o && o.publicKey && o.mediation !== 'conditional' ? ask('get', o.publicKey) : og ? og(o) : Promise.reject(fail('NotSupportedError')); } catch (e) { return Promise.reject(e); } },
        store: function (c) { return C && C.store ? C.store(c) : Promise.resolve(c); },
        preventSilentAccess: function () { return C && C.preventSilentAccess ? C.preventSilentAccess() : Promise.resolve(); }
      };
      try { Object.defineProperty(navigator, 'credentials', { value: api, configurable: true }); }
      catch (e) { try { C.create = api.create; C.get = api.get; } catch (x) {} }
      if (!window.PublicKeyCredential) window.PublicKeyCredential = function PublicKeyCredential() {};
      try { window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = function () { return Promise.resolve(true); }; } catch (e) {}
      window.yadroAppPasskey = true;
    })();
    """
}

/// Один запрос к Face ID: держит контроллер iOS, пока человек смотрит в камеру, и отдаёт ответ странице.
private final class PasskeyRequest: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {

    private weak var window: UIWindow?
    private var controller: ASAuthorizationController?
    private var done: (([String: Any]) -> Void)?

    init(window: UIWindow?, done: @escaping ([String: Any]) -> Void) {
        self.window = window
        self.done = done
        super.init()
    }

    func start(_ request: ASAuthorizationRequest) {
        let c = ASAuthorizationController(authorizationRequests: [request])
        c.delegate = self
        c.presentationContextProvider = self
        controller = c
        c.performRequests()
    }

    private func finish(_ result: [String: Any]) {
        let callback = done
        done = nil
        controller = nil
        DispatchQueue.main.async { callback?(result) }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        if let w = window { return w }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap { $0.windows }.first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController,
                                 didCompleteWithAuthorization authorization: ASAuthorization) {
        if let r = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialRegistration {
            guard let attestation = r.rawAttestationObject else {
                finish(PasskeyBridge.failure("YadroAppError", "iPhone не вернул ключ. Нажмите ещё раз."))
                return
            }
            finish([
                "id": PasskeyBridge.base64url(r.credentialID),
                "clientDataJSON": PasskeyBridge.base64url(r.rawClientDataJSON),
                "attestationObject": PasskeyBridge.base64url(attestation)
            ])
        } else if let a = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion {
            finish([
                "id": PasskeyBridge.base64url(a.credentialID),
                "clientDataJSON": PasskeyBridge.base64url(a.rawClientDataJSON),
                "authenticatorData": PasskeyBridge.base64url(a.rawAuthenticatorData),
                "signature": PasskeyBridge.base64url(a.signature),
                "userHandle": PasskeyBridge.base64url(a.userID)
            ])
        } else {
            finish(PasskeyBridge.failure("NotAllowedError", "Вход не подтверждён. Нажмите ещё раз."))
        }
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let ns = error as NSError
        NSLog("[Ядро] Face ID: %@ %ld %@", ns.domain, ns.code, ns.localizedDescription)
        guard ns.domain == ASAuthorizationError.errorDomain else {
            finish(PasskeyBridge.failure("NotAllowedError", ns.localizedDescription))
            return
        }
        switch ns.code {
        case ASAuthorizationError.canceled.rawValue:
            // человек закрыл окно, или на iPhone нет ключа и он отказался от входа с другого устройства
            finish(PasskeyBridge.failure("NotAllowedError", "Вход не подтверждён"))
        case 1006: // matchedExcludedCredential (iOS 18): ключ для этого аккаунта на iPhone уже есть
            finish(PasskeyBridge.failure("InvalidStateError", "На этом iPhone ключ уже есть"))
        case ASAuthorizationError.failed.rawValue:
            // чаще всего: iOS ещё не подтвердила связь приложения с yadro-dnevnik.ru (файл на сайте, кэш Apple)
            let text = ns.localizedDescription.lowercased()
            if text.contains("associated") || text.contains("domain") || text.contains("not associated") {
                finish(PasskeyBridge.failure("YadroAppError",
                    "Face ID в приложении ещё не подключён к сайту. Войдите через MAX, а Face ID заработает после обновления."))
            } else {
                finish(PasskeyBridge.failure("YadroAppError", "Face ID не сработал. Нажмите ещё раз или войдите через MAX."))
            }
        default:
            finish(PasskeyBridge.failure("YadroAppError", "Face ID не сработал. Нажмите ещё раз или войдите через MAX."))
        }
    }
}
