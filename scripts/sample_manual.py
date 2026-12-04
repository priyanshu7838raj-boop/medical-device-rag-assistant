"""Create the clearly labeled sample document used by the app and retrieval checks."""
from pathlib import Path
from reportlab.lib.colors import HexColor
from reportlab.pdfgen import canvas

destination = Path(__file__).resolve().parents[1] / "frontend/public/sample-manual.pdf"
destination.parent.mkdir(parents=True, exist_ok=True)
pdf = canvas.Canvas(str(destination))
pdf.setTitle("Fieldnote Mini Camera — Sample Manual")
pages = [
    ("01 / Get to know your camera", [
        "FIELDNOTE MINI CAMERA", "Sample user manual / fictional product for testing", "",
        "Getting started", "1. Insert a microSD card with the camera powered off.",
        "2. Hold the power button for two seconds to turn the camera on.",
        "3. Select your language and set the date and time.",
        "4. Press the shutter button halfway to focus, then fully to capture.", "",
        "In the box", "Camera, wrist strap, USB-C cable, and quick-start guide.",
        "A memory card and USB power adapter are sold separately."
    ]),
    ("02 / Power and charging", [
        "POWER & CHARGING", "Battery: rechargeable FN-120 lithium-ion battery (1200 mAh).", "",
        "Charge the camera", "Turn the camera off. Connect the USB-C cable to a 5V / 2A adapter.",
        "The charging light is amber while charging and green when complete.",
        "A full charge takes approximately 90 minutes at room temperature.",
        "Disconnect the cable when charging is complete.", "",
        "Battery care", "Do not charge below 0 degrees C or above 40 degrees C.",
        "If the battery swells or leaks, stop using the camera immediately.",
        "Never open, puncture, or place the battery near a heat source."
    ]),
    ("03 / Troubleshooting and care", [
        "TROUBLESHOOTING", "Camera will not turn on: charge for at least 15 minutes, then retry.",
        "Memory card error E02: turn off the camera and reinsert the card.",
        "Back up your photos before formatting the card in Settings > Storage.",
        "A blinking red light means the battery is low. Charge before recording.", "",
        "Factory reset", "Open Settings > System > Reset Settings and confirm.",
        "This resets preferences but does not delete photos on the memory card.", "",
        "Care and safety", "Clean the lens with a dry microfiber cloth.",
        "The camera is not waterproof. Keep it away from water and steam.",
        "Store the camera in a cool, dry place away from direct sunlight."
    ]),
]
for number, (heading, lines) in enumerate(pages, 1):
    pdf.setFillColor(HexColor("#0f172a"))
    pdf.rect(0, 760, 600, 82, fill=1, stroke=0)
    pdf.setFillColor(HexColor("#67e8f9"))
    pdf.setFont("Helvetica-Bold", 17)
    pdf.drawString(48, 795, "Fieldnote / Mini")
    pdf.setFillColor(HexColor("#334155"))
    pdf.setFont("Helvetica-Bold", 16)
    pdf.drawString(48, 717, heading)
    text = pdf.beginText(48, 675)
    text.setFont("Helvetica", 11)
    text.setLeading(24)
    for line in lines:
        text.textLine(line)
    pdf.drawText(text)
    pdf.setFont("Helvetica", 9)
    pdf.drawString(48, 40, f"SAMPLE DOCUMENT / Not a real product manual                         Page {number} of 3")
    pdf.showPage()
pdf.save()
print("Created 3-page sample manual.")
