pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Rectangle {
    id: bar
    objectName: "themeBar"
    height: 66
    radius: Math.min(20, Ui.radius)
    color: Ui.alpha(Ui.popup, Ui.translucentSettings ? .72 : .85)
    border.color: Ui.glassEdge
    RowLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 10
        Loader {
            active: bar.visible
            Layout.preferredWidth: 75
            Layout.preferredHeight: 46
            sourceComponent: ThemePreview { entry: Ui.themes.current }
        }
        ColumnLayout {
            spacing: 1
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: Ui.themes.name
                size: 15
                font.weight: Font.Bold
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: Ui.themes.dirty ? Ui.t("Есть изменения", "Modified") :
                      Ui.family + "  ·  " + Ui.prefs.interfaceFontSize + "%"
                size: 12
                color: Ui.themes.dirty ? Ui.glassLight : Ui.settingsHint
            }
        }
        SettingButton {
            objectName: "undoTheme"
            visible: !!Ui.themes.previous || (Ui.themes.dirty && !!Ui.themes.source)
            text: Ui.themes.previous ? Ui.t("Отменить", "Undo") : Ui.t("Сбросить", "Reset")
            hint: Ui.themes.previous ? Ui.t("Вернуть прошлое оформление", "Restore previous appearance") :
                                       Ui.t("Вернуть исходную тему", "Reset to preset")
            onClicked: {
                if (Ui.themes.previous) Ui.themes.undo()
                else Ui.themes.choose(Ui.themes.source.id)
            }
        }
        SettingButton {
            objectName: "saveTheme"
            primary: true
            text: Ui.t("Сохранить", "Save")
            hint: Ui.t("Сохранить оформление", "Save appearance")
            keyText: Ui.shortcuts.saveOrCollapse[0]
            onClicked: Ui.themes.saveRequested()
        }
    }
}
