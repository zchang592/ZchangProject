import SwiftUI
import WidgetKit
import AppIntents

enum Destination: String,AppEnum {
    case direct,cloud,note
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "ZSend"
    static var caseDisplayRepresentations: [Self:DisplayRepresentation] = [
        .direct:"局域网直传 · Direct", .cloud:"云端保存 · Cloud", .note:"文本 · Note"
    ]
}
struct Preferences: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "ZSend"
    @Parameter(title:"默认操作 · Default action",default:.direct) var destination:Destination
}
struct Entry:TimelineEntry { let date:Date; let key:Destination }
struct Provider:AppIntentTimelineProvider {
    func placeholder(in context:Context)->Entry {Entry(date:Date(),key:.direct)}
    func snapshot(for configuration:Preferences,in context:Context) async -> Entry {Entry(date:Date(),key:configuration.destination)}
    func timeline(for configuration:Preferences,in context:Context) async -> Timeline<Entry> {
        Timeline(entries:[Entry(date:Date(),key:configuration.destination)],policy:.never)
    }
}
struct Face:View {
    let entry:Entry
    @Environment(\.widgetFamily) var family
    var body:some View {
        let cn = Locale.preferredLanguages.first?.hasPrefix("zh") == true
        let labels = cn ? ["局域网直传","云端保存","文本速记"] : ["Local transfer","Cloud","Quick note"]
        let keys:[Destination] = [.direct,.cloud,.note]
        let icons = ["arrow.up.right","icloud","square.and.pencil"]
        let index = keys.firstIndex(of:entry.key) ?? 0
        VStack(alignment:.leading){
            Text("ZSend").font(.title2).bold()
            Spacer()
            if family == .systemSmall {
                Image(systemName:icons[index]).font(.title)
                Text(labels[index]).font(.callout)
            } else {
                ForEach(0..<3,id:\.self) { i in
                    Link(destination:URL(string:"zsend://"+keys[i].rawValue)!) {
                        HStack {Image(systemName:icons[i]);Text(labels[i]);Spacer();Image(systemName:"chevron.right")}
                    }.font(family == .systemLarge ? .title3 : .callout)
                    if family == .systemLarge { Divider(); Spacer() }
                }
            }
        }.frame(maxWidth:.infinity,alignment:.leading)
         .containerBackground(.background,for:.widget)
         .widgetURL(URL(string:"zsend://"+entry.key.rawValue))
    }
}
@main struct ZWidget:Widget {
    var body:some WidgetConfiguration {
        AppIntentConfiguration(kind:"ZSendQuick",intent:Preferences.self,provider:Provider()){ Face(entry:$0) }
            .configurationDisplayName("ZSend")
            .supportedFamilies([.systemSmall,.systemMedium,.systemLarge])
    }
}
