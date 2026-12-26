#if DEBUG
import Foundation
import WebKit

/// Проверка в симуляторе (scripts/simulator_check.sh): экраны открываются из приложения без сайта, библиотеки и
/// воркеры запускаются, вход переживает перезапуск, расписание доходит до хранилища виджета.
/// В сборку для TestFlight этот файл не попадает (только Debug).
enum SelfTest {
    static func runIfNeeded(_ webView: WKWebView) {
        guard ProcessInfo.processInfo.environment["YADRO_SELFTEST"] == "1" else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) {
            webView.evaluateJavaScript("location.reload()")
            DispatchQueue.main.asyncAfter(deadline: .now() + 10) { check(webView) }
        }
    }

    private static func check(_ webView: WKWebView) {
        webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            var out: [String: Any]
            switch result {
            case .success(let value): out = value as? [String: Any] ?? ["error": "пустой ответ"]
            case .failure(let error): out = ["error": String(describing: error)]
            }
            out["widgetLesson"] = ScheduleStore.load()?.days.first?.l.first?.s ?? ""
            webView.evaluateJavaScript("window.webkit.messageHandlers.yadroWidget.postMessage('')") { _, _ in
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                    out["widgetCleared"] = ScheduleStore.load() == nil
                    let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("selftest.json")
                    if let data = try? JSONSerialization.data(withJSONObject: out, options: [.prettyPrinted, .sortedKeys]) { try? data.write(to: file) }
                }
            }
        }
    }

    private static let script = """
    const out = {};
    const t = async (k, f) => { try { out[k] = await Promise.race([f(), new Promise((_, no) => setTimeout(() => no(new Error('долго')), 40000))]); } catch (e) { out[k] = 'ОШИБКА ' + (e && e.message || e); } };
    out.href = location.href; out.build = BUILD; out.secure = isSecureContext;
    out.runs = +(localStorage.getItem('selftest') || 0) + 1; localStorage.setItem('selftest', out.runs);
    out.login = !!document.getElementById('yd-login') || !!document.querySelector('.yd-login');
    out.passkey = !!window.yadroAppPasskey;
    await t('fonts', async () => { await document.fonts.load('16px Inter', 'Ядро'); return document.fonts.check('16px Inter', 'Ядро'); });
    await t('site', async () => { try { await fetch('/robots.txt', { cache: 'no-store' }); return 'доступен'; } catch (e) { return 'недоступен'; } });
    await t('api', async () => { const r = await fetch('https://functions.yandexcloud.net/d4emaagg63hplr8c38ok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"a":"me"}' }); return typeof (await r.json()); });
    await t('qr', async () => (await regQr('https://yadro-ed.ru')).length > 1000);
    await t('xlsx', async () => { await loadScript(LIBS.xlsx); return typeof XLSX.read; });
    await t('ocr', async () => { const c = document.createElement('canvas'); c.width = 700; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 700, 160); x.fillStyle = '#000'; x.font = '60px Arial'; x.fillText('Алгебра и физика', 30, 100); const b = await new Promise(r => c.toBlob(r)); return (await impOcrText(b)).trim(); });
    await t('pdfWorker', async () => { await loadScript(LIBS.pdf); const w = new Worker(LIBS.pdfWorker); return await new Promise((ok, no) => { w.onerror = e => no(new Error('воркер не запустился')); w.onmessage = () => ok(true); }); });
    window.webkit.messageHandlers.yadroWidget.postMessage(JSON.stringify({ v: 1, who: '', days: [{ d: '2026-12-26', l: [{ n: 1, s: 'Алгебра', a: '08:30', b: '09:10', r: '214', t: '' }] }] }));
    await new Promise(r => setTimeout(r, 800));
    return out;
    """
}
#endif
