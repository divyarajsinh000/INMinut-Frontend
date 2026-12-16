import { StyleSheet } from "react-native";

export const embedCardStyles = StyleSheet.create({
  card: {
    marginBottom: 16,
    overflow: "hidden",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FFFFFF",
    shadowColor: "#111111",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  cardDark: {
    borderColor: "#334155",
    backgroundColor: "#1E293B",
  },
  header: {
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
  },
  headerDark: {
    borderBottomColor: "#334155",
    backgroundColor: "#1E293B",
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    color: "#F97316",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  eyebrowDark: {
    color: "#FB923C",
  },
  title: {
    marginTop: 3,
    color: "#111827",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  titleDark: {
    color: "#F8FAFC",
  },
  shareButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
  },
  shareButtonDark: {
    borderColor: "#475569",
    backgroundColor: "#334155",
  },
  webview: {
    flex: 1,
    backgroundColor: "transparent",
  },
});
