// macOS, run in a foreground GUI session from the repo root:
// clang -fobjc-arc -framework AppKit scripts/fixtures/cef-panel.m -o /tmp/cef-panel && /tmp/cef-panel
#import "../../crates/cef-view/src/mac.m"
#import <unistd.h>

// Run the real host panel in a separate process, with layout heartbeats
// suspended while the owner tracks a system menu. isVisible alone passes
// even when the WebView has completely obscured the panel.
static int checkPanel(int owner) {
    dog_cef_prepare();
    [NSApp finishLaunching];
    dog_cef_parent();
    dog_cef_place(100, NSMaxY(NSScreen.screens.firstObject.frame)-420, 320, 320, getppid(), owner);
    int covered = 0, samples = 0;
    NSTimeInterval start = NSProcessInfo.processInfo.systemUptime;
    while (NSProcessInfo.processInfo.systemUptime - start < 4.2) {
        dog_cef_events();
        if (NSProcessInfo.processInfo.systemUptime - start > 0.5) {
            samples++;
            if ([NSWindow windowNumberAtPoint:NSMakePoint(260,260) belowWindowWithWindowNumber:0]
                    != panel.windowNumber) covered++;
        }
        usleep(8000);
    }
    fprintf(stderr, "Panel covered in %d of %d samples\n", covered, samples);
    return covered || samples < 100;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc > 1) return checkPanel(atoi(argv[1]));
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        [NSApp finishLaunching];
        NSWindow *owner = [[NSWindow alloc] initWithContentRect:NSMakeRect(80,80,400,400)
            styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        [NSApp activateIgnoringOtherApps:YES];
        [owner makeKeyAndOrderFront:nil];
        NSTask *task = [NSTask new];
        task.launchPath = NSProcessInfo.processInfo.arguments[0];
        task.arguments = @[@(owner.windowNumber).stringValue];
        [task launch];
        __block BOOL tracked = NO;
        [NSTimer scheduledTimerWithTimeInterval:1 repeats:NO block:^(NSTimer *timer) {
            NSMenu *menu = [NSMenu new];
            [menu addItemWithTitle:@"Record" action:nil keyEquivalent:@""];
            [owner makeKeyAndOrderFront:nil];
            NSTimer *stop = [NSTimer timerWithTimeInterval:2.6 repeats:NO block:^(NSTimer *timer) {
                [menu cancelTracking];
            }];
            [NSRunLoop.mainRunLoop addTimer:stop forMode:NSEventTrackingRunLoopMode];
            NSTimeInterval start = NSProcessInfo.processInfo.systemUptime;
            [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(280,365) inView:owner.contentView];
            [stop invalidate];
            NSTimeInterval elapsed = NSProcessInfo.processInfo.systemUptime - start;
            tracked = elapsed >= 2.5;
            fprintf(stderr, "Menu tracked for %.2fs\n", elapsed);
        }];
        while (task.running) [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
        return !tracked || task.terminationStatus;
    }
}
