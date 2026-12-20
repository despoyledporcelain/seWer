import QtQuick
import QtTest
import "../ui" as Controls

Item {
    id: root
    width: 300
    height: 140

    Component {
        id: banner
        Controls.SettingsStars {
            width: 250
            height: 100
            position: 3
            reduced: false
            artPath: Qt.resolvedUrl("../assets/").toString()
        }
    }

    TestCase {
        name: "SettingsStars"
        when: windowShown

        function test_directionsAndCenters() {
            const item = createTemporaryObject(banner, root)
            verify(!!item, "Component exists")
            const stars = ["Left", "Middle", "Right"].map(side => {
                const star = findChild(item, "settingsStar" + side)
                verify(!!star, "Object exists")
                tryCompare(star, "status", Image.Ready)
                return { star, angle: star.rotation, x: star.x, y: star.y }
            })
            item.position = 4
            for (const {star,angle,x,y} of stars) {
                tryCompare(star, "rotation", angle + star.degrees)
                compare(star.x, x)
                compare(star.y, y)
            }
            item.position = 3
            for (const {star,angle,x,y} of stars) {
                tryCompare(star, "rotation", angle)
                compare(star.x, x)
                compare(star.y, y)
            }
        }

        function test_libraryToAbout() {
            const item = createTemporaryObject(banner, root, {position: 0})
            verify(!!item, "Component exists")
            const star = findChild(item, "settingsStarRight")
            verify(!!star, "Object exists")
            tryCompare(star, "status", Image.Ready)
            const start = star.rotation
            item.position = 6
            tryCompare(star, "rotation", start + 6 * star.degrees)
            item.position = 3
            item.tab = 2
            tryCompare(star, "rotation", start + 3 * star.degrees)
            item.tab = 0
            tryCompare(star, "rotation", start + star.degrees)
        }

        function test_reverseAndReduce() {
            const item = createTemporaryObject(banner, root)
            verify(!!item, "Component exists")
            const star = findChild(item, "settingsStarRight")
            verify(!!star, "Object exists")
            tryCompare(star, "status", Image.Ready)
            const start = star.rotation
            item.position++
            tryVerify(() => star.rotation > start && star.rotation < start + star.degrees)
            const mid = star.rotation
            item.position--
            compare(star.rotation, mid)
            tryVerify(() => star.rotation < mid)
            item.reduced = true
            const stopped = star.rotation
            item.position++
            wait(100)
            compare(star.rotation, stopped)
        }
    }
}
