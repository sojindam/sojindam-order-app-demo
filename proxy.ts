import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "sojindam_session";

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (
    (pathname.startsWith("/order") || pathname.startsWith("/orders") || pathname.startsWith("/summary")) &&
    !hasSession
  ) {
    if (pathname.startsWith("/order") && searchParams.get("code")) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (pathname.startsWith("/admin") && pathname !== "/admin/login" && !hasSession) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/order/:path*", "/orders/:path*", "/summary/:path*", "/admin/:path*"],
};
