package ai.aether.companion

/**
 * Independent system-wide floating 3D Hologram overlay service for AERIS (LYRA / SERA voice).
 */
class AerisOverlayService : BaseCompanionOverlayService() {
    override val companionId: String = "aeris"
    override val companionTitle: String = "AERIS"
    override val channelId: String = "aeris_overlay_channel"
    override val notificationId: Int = 102
    override val initialOffsetX: Int = 220
    override val initialOffsetY: Int = 120
    override val initialRouteHash: String = "#aeris"
    override val accentHex: String = "#c4b5fd"
}
