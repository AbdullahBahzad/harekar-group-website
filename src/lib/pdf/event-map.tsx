import { Polygon, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { MAP_H, MAP_W, PIN, eventMapLayout, type MappedEvent } from "@/lib/event-map-layout";
import {
  CATEGORY_COLOR,
  CATEGORY_HEADING,
  CLASSIFICATION_LABEL,
  GOVERNORATE_LABEL,
  UNCATEGORISED_COLOR,
  UNCATEGORISED_HEADING,
  categoryColor,
  locationLine,
} from "./report-labels";

/**
 * An event map for report PDFs: Iraq's border and governorates drawn as
 * vectors, zoomed to the events being shown, with a numbered pin per event
 * and a key listing them.
 *
 * Drawn from the boundary data the site already ships rather than map tiles,
 * so a PDF renders offline, identically every time, with no tile-server terms
 * to satisfy. Shared by every report type: a daily map is just this with one
 * day's events, a weekly map with a week's.
 *
 * Numbers are the caller's: an event's number here matches the number printed
 * beside it in the report body.
 */

export { fitBounds, projector, type Bounds, type MappedEvent } from "@/lib/event-map-layout";

const styles = StyleSheet.create({
  frame: {
    width: MAP_W,
    height: MAP_H,
    position: "relative",
    overflow: "hidden",
    borderWidth: 0.75,
    borderColor: "#b9b2a3",
  },
  placeLabel: {
    fontFamily: ["Caladea", "NotoNaskhArabic"],
    position: "absolute",
    fontSize: 6.5,
    color: "#8f877a",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  pin: {
    position: "absolute",
    width: PIN,
    height: PIN,
    borderRadius: PIN / 2,
    borderWidth: 1.2,
    alignItems: "center",
    justifyContent: "center",
  },
  pinText: { fontSize: 6.5, fontFamily: ["Caladea", "NotoNaskhArabic"], fontWeight: "bold" },
  keyRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6, marginBottom: 8 },
  keyItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  keySwatch: { width: 7, height: 7, borderRadius: 3.5 },
  keyText: { fontSize: 7, color: "#555" },
  note: { fontSize: 7, color: "#777", marginBottom: 6 },
  tableHead: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#1a1712",
    paddingBottom: 2,
    marginBottom: 1,
  },
  th: { fontSize: 7, fontFamily: ["Caladea", "NotoNaskhArabic"], fontWeight: "bold", color: "#555", textTransform: "uppercase" },
  row: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#ddd",
    paddingVertical: 2.5,
  },
  colNo: { width: "7%", fontSize: 7.5, fontFamily: ["Caladea", "NotoNaskhArabic"], fontWeight: "bold" },
  colDate: { width: "13%", fontSize: 7.5 },
  colTitle: { width: "45%", fontSize: 7.5 },
  colPlace: { width: "22%", fontSize: 7.5, color: "#444" },
  colType: { width: "13%", fontSize: 7.5, color: "#444" },
});

export function EventMap({
  events,
  width = MAP_W,
  fills,
}: {
  events: MappedEvent[];
  width?: number;
  /** Governorate fills, e.g. coloured from the risk matrix; none = outlines only. */
  fills?: Partial<Record<string, string>>;
}) {
  const layout = eventMapLayout(events, width);
  if (!layout) return null;
  const { mapW, mapH, border, shapes, labels, pins, listed, categoriesShown, approximate, showDates } = layout;

  return (
    <View>
      {/* The map, its key and note keep together; the list below may run on to the next page. */}
      <View wrap={false}>
      <View style={[styles.frame, { width: mapW, height: mapH }]}>
        <Svg width={mapW} height={mapH}>
          <Rect x={0} y={0} width={mapW} height={mapH} fill="#e8ecee" />
          <Polygon points={border} fill="#f8f5ee" stroke="#6f675a" strokeWidth={1} />
          {shapes.map((shape, i) => (
            <Polygon key={`${shape.key}-${i}`} points={shape.points} fill={fills?.[shape.key] ?? "none"} stroke="#c7bda8" strokeWidth={0.6} />
          ))}
        </Svg>

        {labels.map((label) => (
          // Below the centre point: hollow "governorate only" pins sit exactly
          // on it, and a label there would run underneath them.
          <Text key={label.key} style={[styles.placeLabel, { left: label.x - 20, top: label.y + 9 }]}>
            {GOVERNORATE_LABEL[label.key]}
          </Text>
        ))}

        {pins.map(({ event, x, y }, pinIndex) => {
          const color = categoryColor(event.item.category);
          return (
            <View
              key={`${event.number}-${pinIndex}`}
              style={[
                styles.pin,
                {
                  left: x - PIN / 2,
                  top: y - PIN / 2,
                  borderColor: color,
                  backgroundColor: event.pin.approximate ? "#ffffff" : color,
                },
              ]}
            >
              <Text style={[styles.pinText, { color: event.pin.approximate ? color : "#ffffff" }]}>
                {event.number}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.keyRow}>
        {categoriesShown.map((category) => (
          <View key={category ?? "none"} style={styles.keyItem}>
            <View
              style={[
                styles.keySwatch,
                { backgroundColor: category ? CATEGORY_COLOR[category] : UNCATEGORISED_COLOR },
              ]}
            />
            <Text style={styles.keyText}>
              {category ? CATEGORY_HEADING[category] : UNCATEGORISED_HEADING}
            </Text>
          </View>
        ))}
      </View>
      {approximate && (
        <Text style={styles.note}>
          Hollow pins mark events located only to their governorate; they are drawn at its centre.
        </Text>
      )}
      </View>

      <View style={styles.tableHead} minPresenceAhead={30}>
        <Text style={[styles.th, styles.colNo]}>No.</Text>
        {showDates && <Text style={[styles.th, styles.colDate]}>Date</Text>}
        <Text style={[styles.th, showDates ? styles.colTitle : { width: "58%" }]}>Event</Text>
        <Text style={[styles.th, styles.colPlace]}>Location</Text>
        <Text style={[styles.th, styles.colType]}>Type</Text>
      </View>
      {listed.map((event) => (
        <View key={event.number} style={styles.row} wrap={false}>
          <Text style={styles.colNo}>{event.number}</Text>
          {showDates && <Text style={styles.colDate}>{event.dateLabel ?? ""}</Text>}
          <Text style={[styles.colTitle, showDates ? {} : { width: "58%" }]}>{event.item.title}</Text>
          <Text style={styles.colPlace}>{locationLine(event.item) || "—"}</Text>
          <Text style={styles.colType}>
            {event.item.classification ? CLASSIFICATION_LABEL[event.item.classification] : "—"}
          </Text>
        </View>
      ))}
    </View>
  );
}
