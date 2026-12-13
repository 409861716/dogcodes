#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#import <objc/message.h>

// The isolated browser process owns its AppKit event loop.
@protocol CrAppProtocol
- (BOOL)isHandlingSendEvent;
@end
@protocol CrAppControlProtocol <CrAppProtocol>
- (void)setHandlingSendEvent:(BOOL)value;
@end
@protocol CefAppProtocol <CrAppControlProtocol>
@end
static BOOL inEvent;
void dog_cef_layout(void *handle, int x, int y, int w, int h) {
    NSView *view = (__bridge NSView*)handle;
    NSView *parent = view.superview;
    if (!parent || w<=0 || h<=0) { view.hidden = YES; return; }
    NSRect frame = NSMakeRect(x, parent.isFlipped ? y : NSHeight(parent.bounds)-y-h, w,h);
    view.frame = NSIntersectionRect(frame, parent.bounds);
    view.hidden = NO;
}
@interface DogApplication : NSApplication<CefAppProtocol>
@end
@implementation DogApplication
- (BOOL)isHandlingSendEvent {return inEvent;}
- (void)setHandlingSendEvent:(BOOL)value {inEvent=value;}
- (void)sendEvent:(NSEvent*)event {
    BOOL previous=inEvent;
    inEvent=YES;
    @try {[super sendEvent:event];} @finally {inEvent=previous;}
}
@end
int dog_cef_prepare(void) { return [DogApplication sharedApplication]!=nil; }
@interface DogPanel : NSPanel
@property(nonatomic) NSInteger ownerWindow;
@property(nonatomic) pid_t ownerPid;
@end
@implementation DogPanel
- (BOOL)canBecomeKeyWindow {return YES;}
// The WebView and the panel are in different processes, so AppKit cannot
// attach this as a child window. Keep it one level above the ordinary host
// during toolbar clicks, including while NSMenu runs its tracking loop.
- (void)syncOrder {
    if (!self.ownerWindow) return;
    pid_t active = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
    BOOL background = active != self.ownerPid && active != NSProcessInfo.processInfo.processIdentifier;
    NSWindowLevel level = background ? NSNormalWindowLevel : NSNormalWindowLevel + 1;
    BOOL changed = self.level != level;
    self.ignoresMouseEvents = background;
    if (changed) self.level = level;
    if (!self.visible || changed) {
        if (background) [self orderWindow:NSWindowAbove relativeTo:self.ownerWindow];
        else [self orderFront:nil];
    }
}
- (void)activationChanged:(NSNotification *)notification {
    [self syncOrder];
}
@end
static DogPanel *panel;
void *dog_cef_parent(void) {
    panel = [[DogPanel alloc] initWithContentRect:NSMakeRect(0,0,800,600)
        styleMask:NSWindowStyleMaskBorderless|NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO];
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:panel selector:@selector(activationChanged:)
        name:NSWorkspaceDidActivateApplicationNotification object:nil];
    panel.hasShadow=NO;
    panel.hidesOnDeactivate=NO;
    panel.releasedWhenClosed=NO;
    panel.collectionBehavior=NSWindowCollectionBehaviorFullScreenAuxiliary|NSWindowCollectionBehaviorMoveToActiveSpace;
    return (__bridge void*)panel.contentView;
}
// A native menu or an occluded WebKit window can suspend layout heartbeats.
// Check only our host window's metadata, never capture the desktop.
static BOOL ownerOnScreen(int owner, int number) {
    @autoreleasepool {
        if (owner <= 0 || number <= 0) return NO;
        NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
            kCGWindowListOptionIncludingWindow, (CGWindowID)number));
        NSDictionary *info = windows.firstObject;
        return [info[(__bridge NSString *)kCGWindowOwnerPID] intValue] == owner &&
            [info[(__bridge NSString *)kCGWindowIsOnscreen] boolValue];
    }
}
int dog_cef_keep_layout(void) {
    return panel.visible && ownerOnScreen(panel.ownerPid, (int)panel.ownerWindow);
}
int dog_cef_place(int x,int y,int w,int h,int owner,int number) {
    if (w<=0 || h<=0 || !ownerOnScreen(owner, number)) {
        panel.ownerWindow = 0;
        if(panel.visible)[panel orderOut:nil];
        return 0;
    }
    NSRect rect=NSMakeRect(x,NSMaxY(NSScreen.screens.firstObject.frame)-y-h,w,h);
    if (!NSEqualRects(panel.frame,rect)) [panel setFrame:rect display:YES];
    panel.ownerPid = owner;
    panel.ownerWindow = number;
    [panel syncOrder];
    return panel.visible && (panel.occlusionState & NSWindowOcclusionStateVisible);
}
void dog_cef_events(void) {
    @autoreleasepool {
        NSEvent *event;
        while ((event=[NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate distantPast] inMode:NSDefaultRunLoopMode dequeue:YES])) [NSApp sendEvent:event];
    }
}

int dog_cef_number(void *window) {return (int)[[(__bridge NSView*)window window] windowNumber];}
