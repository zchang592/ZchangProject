import os
import SwiftUI
import WidgetKit

struct Entry:TimelineEntry { let date:Date }
struct Provider:TimelineProvider {
    func placeholder(in context:Context)->Entry { Entry(date:Date()) }
    func getSnapshot(in context:Context,completion:@escaping(Entry)->Void) { completion(placeholder(in:context)) }
    func getTimeline(in context:Context,completion:@escaping(Timeline<Entry>)->Void) {
        completion(Timeline(entries:[placeholder(in:context)],policy:.never))
    }
}
struct Face:View {
    @Environment(\.widgetFamily) var family
    let cn = Locale.preferredLanguages.first?.hasPrefix("zh") == true
    var size:String { family == .systemSmall ? "small" : family == .systemMedium ? "medium" : "large" }
    func url(_ action:String)->URL { URL(string:"zsend://quick-\(action)-\(size)")! }
    var text:some View {
        Link(destination:url("text")) {
            Label(cn ? "粘贴文本" : "Paste text",systemImage:"doc.on.clipboard")
                .frame(maxWidth:.infinity,maxHeight:.infinity)
                .background(.primary.opacity(0.08),in:RoundedRectangle(cornerRadius:9))
        }
    }
    var files:some View {
        Link(destination:url("files")) {
            Label(cn ? "云端" : "Cloud",systemImage:"folder.badge.plus")
                .frame(maxWidth:.infinity,maxHeight:.infinity)
                .overlay(RoundedRectangle(cornerRadius:9).stroke(.secondary,style:StrokeStyle(dash:[4,3])))
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:9) {
            Text("ZSend").font(.headline)
            text
            HStack(spacing:6) {
                Link(destination:url("lan")) {
                    Label(cn ? "局域网" : "LAN",systemImage:"wifi")
                        .frame(maxWidth:.infinity,maxHeight:.infinity)
                        .background(.primary.opacity(0.08),in:RoundedRectangle(cornerRadius:9))
                }
                files
            }.minimumScaleFactor(0.7)
            if family != .systemSmall {
                Link(destination:url("text")) {Label(cn ? "查看最近云端记录" : "Recent uploads",systemImage:"clock")}
            }
        }
        .font(family == .systemLarge ? .body : .caption)
        .containerBackground(.background,for:.widget)
        .widgetURL(url("text"))
    }
}
@main struct ZWidget:Widget {
    init() { Logger(subsystem:"io.github.zchang592.zsend.widget",category:"startup").notice("ZSend WidgetKit entry initialized") }
    var body:some WidgetConfiguration {
        StaticConfiguration(kind:"ZSendQuick",provider:Provider()) { _ in Face() }
            .configurationDisplayName("ZSend")
            .supportedFamilies([.systemSmall,.systemMedium,.systemLarge])
    }
}
