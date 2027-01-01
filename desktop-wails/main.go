package main

import (
	"embed"

	"github.com/shopspring/decimal"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

func init() {
	decimal.MarshalJSONWithoutQuotes = true
}

func main() {
	app := NewApp()

	err := wails.Run(&options.App{
		Title:            "PortfolioTrckr V2 — Stock ACB Tracker",
		Width:            1280,
		Height:           760,
		MinWidth:         960,
		MinHeight:        620,
		Frameless:        false,
		Fullscreen:       false,
		WindowStartState: options.Normal,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 15, G: 23, B: 42, A: 255}, // Slate 900
		OnStartup:        app.Startup,
		OnShutdown:       app.Shutdown,
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: "jshah.stock-acb-portfolio-tracker.v2",
		},
		Bind: []interface{}{
			app,
		},
		DragAndDrop: &options.DragAndDrop{
			EnableFileDrop:     true,
			DisableWebViewDrop: false,
		},
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			BackdropType:         windows.None,
			Theme:                windows.Dark,
			WindowClassName:      "PortfolioTrckrV2Window",
			CustomTheme: &windows.ThemeSettings{
				DarkModeTitleBar:           windows.RGB(15, 23, 42),    // Slate 900 (#0f172a)
				DarkModeTitleBarInactive:   windows.RGB(15, 23, 42),
				DarkModeTitleText:          windows.RGB(248, 250, 252), // Slate 50
				DarkModeTitleTextInactive:  windows.RGB(148, 163, 184), // Slate 400
				DarkModeBorder:             windows.RGB(30, 41, 59),    // Slate 800
				DarkModeBorderInactive:     windows.RGB(30, 41, 59),
				LightModeTitleBar:          windows.RGB(255, 255, 255),
				LightModeTitleBarInactive:  windows.RGB(241, 245, 249),
				LightModeTitleText:         windows.RGB(15, 23, 42),
				LightModeTitleTextInactive: windows.RGB(100, 116, 139),
				LightModeBorder:            windows.RGB(203, 213, 225),
				LightModeBorderInactive:    windows.RGB(226, 232, 240),
			},
		},
		Mac: &mac.Options{
			TitleBar:             mac.TitleBarDefault(),
			Appearance:           mac.DefaultAppearance,
			WebviewIsTransparent: false,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}

