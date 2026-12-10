import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/connexion", "/auth/confirm", "/auth/callback", "/mot-de-passe-oublie", "/activer"];

/**
 * Rafraîchit la session Supabase à chaque requête et redirige les visiteurs
 * non authentifiés vers la page de connexion. Le contrôle d'accès fin est fait
 * côté serveur (pages / actions) ET en base (RLS).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p));

  if (!data?.claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    if (request.nextUrl.pathname !== "/") url.searchParams.set("suite", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // Compte créé avec un mot de passe provisoire : choix d'un mot de passe
  // personnel obligatoire avant d'accéder à l'application.
  const mustChange = (data?.claims?.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password === true;
  if (mustChange && !isPublic && !request.nextUrl.pathname.startsWith("/definir-mot-de-passe")) {
    const url = request.nextUrl.clone();
    url.pathname = "/definir-mot-de-passe";
    url.search = "?premiere=1";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|brand/|adversaires/|maillots/|fonts/|pdfjs/|ffmpeg/|offline.html).*)"],
};
