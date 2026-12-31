import SwiftUI
import AppKit

/// Synthetic snapshots only. Run on macOS CI; no Apple credentials, no push/device requests.
@main struct Preview {
    @MainActor static func main() throws {
        let out = URL(fileURLWithPath: CommandLine.arguments[1])
        let now = Date()
        let sample = SchoolSnapshot.sample(at: now)
        let moment = SchoolMoment(sample, now: now)
        precondition(moment.current?.subject == "Алгебра")
        precondition(moment.next?.subject == "Русский язык")
        precondition(moment.pendingHomework.count == 2 && moment.recentGrades.count == 2)
        precondition(SchoolMoment(sample, now: now.addingTimeInterval(13 * 60)).current == nil)
        precondition(SchoolMoment(sample, now: now.addingTimeInterval(13 * 60)).next?.subject == "Русский язык")
        precondition(SchoolMoment(sample, now: now.addingTimeInterval(37 * 3600)).snapshot == nil)
        precondition(SchoolMoment.dates(sample, after: now).contains(sample.currentLesson!.ends))

        let ms = now.timeIntervalSince1970 * 1000
        let lesson: [String: Any] = ["subject": "Алгебра", "start": ms - 600000, "end": ms + 600000, "teacher":"PRIVATE-TEACHER", "room":"214"]
        var raw: [String: Any] = ["schemaVersion": 1, "role": "student", "generatedAt": ms, "schedule":[lesson],
            "grades":[["subject":"Математика","date":ms,"value":9]], "showGrades":false,
            "token":"PRIVATE-TOKEN", "name":"PRIVATE-STUDENT", "day":["totalLessons":1,"completedLessons":0]]
        let sanitized = SchoolSnapshot.parse(raw, at: now)!
        precondition(sanitized.grades.isEmpty)
        let json = String(data: try JSONEncoder().encode(sanitized), encoding: .utf8)!
        precondition(!json.contains("PRIVATE"))
        precondition(sanitized.schedule.first?.subject == "Алгебра")
        raw["showGrades"] = true
        precondition(SchoolSnapshot.parse(raw, at: now)?.grades.first?.value == "9")
        raw["role"] = "parent"; precondition(SchoolSnapshot.parse(raw, at: now) == nil)
        raw["role"] = "student"; raw["generatedAt"] = ms - 37 * 3600 * 1000
        precondition(SchoolSnapshot.parse(raw, at: now) == nil)
        raw["generatedAt"] = ms; raw["schemaVersion"] = 2
        precondition(SchoolSnapshot.parse(raw, at: now) == nil)

        for scheme in [ColorScheme.light, .dark] {
            let suffix = scheme == .dark ? "temnaya" : "svetlaya"
            let cards = VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 16) {
                    card(SchoolCard(moment: moment, mode: .schedule, small: true), 158, 158, scheme)
                    card(SchoolCard(moment: moment, mode: .current), 338, 158, scheme)
                    card(SchoolCard(moment: moment, mode: .schedule), 338, 158, scheme)
                }
                HStack(alignment: .top, spacing: 16) {
                    card(SchoolCard(moment: moment, mode: .homework), 338, 158, scheme)
                    card(SchoolCard(moment: moment, mode: .tests), 338, 158, scheme)
                }
                HStack(alignment: .top, spacing: 16) {
                    card(SchoolCard(moment: moment, mode: .grades), 338, 158, scheme)
                    card(SchoolCard(moment: moment, mode: .changes), 338, 158, scheme)
                }
                HStack(alignment: .top, spacing: 16) {
                    card(SchoolCard(moment: moment, mode: .day, large: true), 338, 354, scheme)
                    VStack(spacing: 16) {
                        card(SchoolCard(moment: moment, mode: .homework, small: true), 158, 158, scheme)
                        card(SchoolCard(moment: SchoolMoment(nil, now: now), mode: .schedule, small: true), 158, 158, scheme)
                        SchoolLockView(moment: moment, mode: .schedule, style: .rectangular).frame(width: 160, height: 72)
                        SchoolLockView(moment: moment, mode: .homework, style: .circular).frame(width: 72, height: 72)
                    }
                }
            }.padding(20).background(scheme == .dark ? Color.black : Color(white: 0.94)).environment(\.colorScheme, scheme)
            let renderer = ImageRenderer(content: cards); renderer.scale = 2
            guard let cg = renderer.cgImage, let png = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else {
                fatalError("Не удалось отрисовать виджеты")
            }
            try png.write(to: out.appendingPathComponent("vidzhety-" + suffix + ".png"))
        }
        print("Проверены временные границы, действия после выхода, скрытые оценки, schemaVersion и отсутствие полей имени/токена в снимке.")
    }
    static func card<V: View>(_ v: V, _ w: CGFloat, _ h: CGFloat, _ s: ColorScheme) -> some View {
        v.padding(15).frame(width: w, height: h).background(WidgetPalette(s).paper).cornerRadius(22)
    }
}
