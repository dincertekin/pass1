# pass1's app icon

`pass1.icon` is the Liquid Glass app icon (Apple's Icon Composer format), shared by the iPhone
app (`apps/mobile/app.json`, `ios.icon`) and the Mac desktop app (`apps/desktop/package.mjs`).
The white "1" is a vector glass layer (`Assets/one.svg`) on an automatic gradient made from
pass1's Prussian blue (`#1e4d78`); iOS and macOS draw the shape, lighting and the light, dark
and tinted variants themselves.

Edit it in Icon Composer (Xcode > Open Developer Tool > Icon Composer). The "1" uses the same
shapes as the older icons in `apps/desktop/icons/` (still used for Windows, Linux and macOS
before 26); change them together.
