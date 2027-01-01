//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

void SetMacDockIcon(const void* bytes, int length) {
    @autoreleasepool {
        dispatch_async(dispatch_get_main_queue(), ^{
            [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
            if (bytes != NULL && length > 0) {
                NSData *data = [NSData dataWithBytes:bytes length:length];
                NSImage *image = [[NSImage alloc] initWithData:data];
                if (image) {
                    [NSApp setApplicationIconImage:image];
                    [[NSApp dockTile] display];
                }
            }
        });
    }
}
*/
import "C"
import (
	_ "embed"
	"unsafe"
)

//go:embed build/appicon.png
var appIconBytes []byte

func setPlatformDockIcon() {
	if len(appIconBytes) > 0 {
		C.SetMacDockIcon(unsafe.Pointer(&appIconBytes[0]), C.int(len(appIconBytes)))
	}
}
