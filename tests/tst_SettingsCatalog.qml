import QtQuick
import QtTest
import "../ui" as Controls

Item {
    id: root
    width: 360
    height: 240

    Controls.SettingsCatalog { id: catalog }
    TestCase {
        name: "SettingsCatalog"
        when: windowShown

        function test_multilingual() {
            compare(catalog.find("  Happ ПРОКСИ  ").join(), "connection")
            compare(catalog.find("шрифт TTF").join(), "type")
            compare(catalog.find("подъем").join(), "sync")
            compare(catalog.find("SoundCloud likes").join(), "account")
            compare(catalog.find("live wave").join(), "layout")
            compare(catalog.find("ызщешан").join(), "spotify")
            compare(catalog.find("ghjrcb").join(), "connection")
            compare(catalog.find("стеклянные панели").join(), "controls")
            compare(catalog.find("glass panels").join(), "controls")
        }

        function test_headingPriority() {
            compare(catalog.find("Фон")[0], "background")
            compare(catalog.find("Connection")[0], "connection")
            compare(catalog.find("переход")[0], "fade")
            compare(catalog.find("ИСТОРИЯ")[0], "releases")
            compare(catalog.find("звук")[0], "equalizer")
        }

        function test_blankAndMissing() {
            compare(catalog.find("    ").length, 0)
            compare(catalog.find("?!xyz").length, 0)
        }

        function test_destinations() {
            for (const [key, group] of Object.entries(catalog.groups)) {
                verify(!!catalog.pages[group[0]])
                if (group[0] === "appearance") verify([0,1,2].includes(group[4]))
                compare(catalog.find(group[1]).includes(key), true)
                compare(catalog.find(group[2]).includes(key), true)
            }
        }
    }
}
