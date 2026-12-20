import QtQuick
import QtTest
import "../ui" as Controls

Item {
    id: root
    width: 360
    height: 240

    Component {
        id: rail
        Controls.Rail { width: 220; height: 30; from: 0; to: 100; stepSize: 1; reduced: true }
    }
    TestCase {
        name: "RailTests"
        when: windowShown
        function test_click() {
            const slider = createTemporaryObject(rail, root)
            verify(!!slider, "Component exists")
            mouseClick(slider, 110, 15, Qt.LeftButton)
            tryCompare(slider, "value", 50)
        }
        function test_thumb() {
            const slider = createTemporaryObject(rail, root)
            verify(!!slider, "Component exists")
            const handle = findChild(slider, "thumb")
            verify(!!handle, "Object exists")
            slider.accent = "#ffb264"
            tryCompare(handle, "color", Qt.color("#ffb264"))
        }
        function test_track() {
            const slider = createTemporaryObject(rail, root)
            verify(!!slider, "Component exists")
            const bar = findChild(slider, "railBackground")
            verify(!!bar, "Object exists")
            slider.trackColor = "#181821"
            tryCompare(bar, "color", Qt.color("#181821"))
        }
    }
}
