"""Generate the original, redistributable training fixture. It describes no real device."""
from pathlib import Path
from textwrap import wrap

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


def build():
    destination = Path(__file__).resolve().parents[1] / "samples" / "training-monitor.pdf"
    destination.parent.mkdir(parents=True, exist_ok=True)
    pdf = canvas.Canvas(str(destination), pagesize=A4, invariant=1)
    pdf.setTitle("Aster Training Monitor - Fictional Manual")
    pdf.setAuthor("DocuSense project")
    pages = [
        ("Training simulator overview", [
            "The Aster TM-100 is a fictional medical-device training simulator. It displays prerecorded example signals only. It must never be connected to a person or used for diagnosis, monitoring, treatment, or clinical decisions.",
            "Package contents: one simulator, one USB-C cable, and a printed training card. The training card contains no patient information.",
            "To start a classroom demonstration, connect the simulator to a USB-C power source and hold the Start button for three seconds. Select Demo Library, then choose a prerecorded scenario.",
            "A blue status light means the simulator is ready for classroom demonstration. The display header always shows TRAINING MODE.",
        ]),
        ("Demo files and troubleshooting", [
            "To export synthetic demonstration logs, select Menu > Demo Logs > Export. Connect a USB drive and choose Export CSV. The file is named training-session.csv. It contains synthetic timestamps and scenario labels, never patient records.",
            "Error E07 means a training scenario file is missing. Open Menu > Demo Library > Restore Samples, then restart the demonstration. This procedure concerns simulated files only.",
            "If the blue status light is off, verify the USB-C cable is connected and press Start for three seconds. If the simulator does not respond, stop the exercise and contact the fictional training coordinator.",
            "The simulator supports only the supplied prerecorded demonstration scenarios. It has no clinical measurement functions.",
        ]),
        ("Maintenance, version, and scope", [
            "To view the software version, open Menu > About > Software Version. This fictional manual describes training firmware 1.0.",
            "To reset classroom preferences, open Menu > Settings > Reset Preferences and confirm. The reset restores the default display theme and language. It preserves exported CSV files on external USB storage.",
            "Store the classroom simulator with its power disconnected in a dry cabinet. This document provides no disinfection protocol, calibration specification, dosage guidance, or clinical alarm thresholds.",
            "Educational prototype disclaimer: all names, procedures, specifications, and error codes in this sample are invented for testing document retrieval. Refer to approved manufacturer instructions for any real equipment.",
        ]),
    ]
    for number, (heading, paragraphs) in enumerate(pages, 1):
        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawString(42, 792, "ASTER TM-100 / TRAINING ONLY")
        pdf.setFont("Helvetica-Bold", 14)
        pdf.drawString(42, 752, heading)
        y = 715
        pdf.setFont("Helvetica", 11)
        for paragraph in paragraphs:
            for line in wrap(paragraph, 83):
                pdf.drawString(42, y, line)
                y -= 17
            y -= 18
        pdf.setFont("Helvetica", 9)
        pdf.drawString(42, 35, f"Original fictional sample / CC0-1.0 / Educational use / Page {number} of 3")
        pdf.showPage()
    pdf.save()
    print("Generated 3-page fictional training manual.")


if __name__ == "__main__":
    build()
