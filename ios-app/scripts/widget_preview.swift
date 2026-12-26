import SwiftUI
import AppKit

/// Рисует виджеты в PNG на Mac без симулятора: вызывается из scripts/simulator_check.sh.
@main struct Preview {
    @MainActor static func main() throws {
        let out = URL(fileURLWithPath: CommandLine.arguments[1])
        func l(_ n: Int, _ s: String, _ a: String, _ b: String, _ r: String, c: Int? = nil, x: Int? = nil) -> Schedule.Lesson {
            return Schedule.Lesson(n: n, s: s, a: a, b: b, r: r, t: "", c: c, x: x)
        }
        let wed = Schedule.Day(d: "2027-01-13", l: [
            l(1, "Литература", "08:30", "09:10", "201"), l(2, "Английский", "09:20", "10:00", "312"),
            l(3, "Физкультура", "10:15", "10:55", "Спортзал"), l(4, "Алгебра", "11:10", "11:50", "214", c: 1),
            l(5, "Доп. главы по математике", "12:00", "12:40", "205"), l(6, "Физика", "12:50", "13:30", "118", x: 1),
            l(7, "Русский", "13:40", "14:20", "305")])
        let thu = Schedule.Day(d: "2027-01-14", l: [l(1, "Химия", "08:30", "09:10", "110"), l(2, "История", "09:20", "10:00", "207")])
        let one = Schedule(v: 1, who: "", days: [wed, thu]), kid = Schedule(v: 1, who: "Александр", days: [wed, thu])
        func at(_ h: Int, _ m: Int) -> Date { return Calendar.current.date(from: DateComponents(year: 2027, month: 1, day: 13, hour: h, minute: m))! }
        let cases: [(String, ScheduleMoment)] = [
            ("urok", ScheduleMoment(one, at: at(9, 30))), ("peremena", ScheduleMoment(kid, at: at(10, 58))),
            ("vecher", ScheduleMoment(kid, at: at(18, 0))), ("bez-vhoda", ScheduleMoment(nil, at: at(9, 30)))]
        for (name, m) in cases {
            for scheme in [ColorScheme.light, .dark] {
                let view = HStack(alignment: .top, spacing: 16) {
                    card(SmallView(moment: m), 158, 158, scheme)
                    card(DayView(moment: m, rows: 4), 338, 158, scheme)
                    card(DayView(moment: m, rows: 9), 338, 354, scheme)
                    VStack(alignment: .leading, spacing: 10) {
                        LineView(moment: m).font(.system(size: 15, weight: .semibold))
                        LockView(moment: m).frame(width: 160, height: 72)
                    }.foregroundColor(.white).padding(16).background(Color(red: 0.25, green: 0.3, blue: 0.4)).cornerRadius(20)
                }
                .padding(20).background(scheme == .dark ? Color.black : Color(white: 0.85)).environment(\.colorScheme, scheme)
                let r = ImageRenderer(content: view); r.scale = 2
                let png = NSBitmapImageRep(cgImage: r.cgImage!).representation(using: .png, properties: [:])!
                try png.write(to: out.appendingPathComponent("vidzhet-\(name)-\(scheme == .dark ? "temnaya" : "svetlaya").png"))
            }
        }
        precondition(ScheduleMoment(one, at: at(9, 30)).focus?.s == "Английский")
        precondition(ScheduleMoment(one, at: at(12, 45)).focus?.s == "Русский", "отменённый урок не показываем")
        precondition(ScheduleMoment(one, at: at(14, 20)).title == "Завтра")
        precondition(ScheduleMoment(one, at: at(0, 1).addingTimeInterval(86400 * 5)).kind == .stale)
        precondition(ScheduleMoment.changes(one, after: at(9, 30)).first == at(10, 0))
    }

    static func card<V: View>(_ v: V, _ w: CGFloat, _ h: CGFloat, _ s: ColorScheme) -> some View {
        return v.padding(16).frame(width: w, height: h).background(WidgetPalette(s).paper).cornerRadius(22)
    }
}
