package ai.aether.companion

/**
 * Independent system-wide floating 3D Core overlay service for AETHER (ORION voice).
 */
class AetherOverlayService : BaseCompanionOverlayService() {
    override val companionId: String = "aether"
    override val companionTitle: String = "AETHER"
    override val channelId: String = "aether_overlay_channel"
    override val notificationId: Int = 101
    override val initialOffsetX: Int = 12
    override val initialOffsetY: Int = 120
    override val initialRouteHash: String = "#dashboard"
    override val accentHex: String = "#38bdf8"
}
