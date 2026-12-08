<?php
/**
 * Plugin Name: AD 3D – Inhalte
 * Description: Branchen, Leistungen und Anfragen für die Astro-3D-Website. Liefert alles über /wp-json/ad3d/v1/content.
 * Version: 0.4.0
 * Author: Aleksej Domovec
 * Text Domain: ad3d
 */

if (!defined('ABSPATH')) exit;

const AD3D_KEYS = ['konfigurator', 'visualisierung', 'fotomontage', 'explosion', 'ar', 'websites', 'extra', 'konzept'];
const AD3D_KEY_LABELS = [
	'konfigurator' => '01 · 3D-Konfigurator', 'visualisierung' => '02 · 3D-Visualisierungen', 'fotomontage' => '03 · 3D-Fotomontagen',
	'explosion' => '04 · Explosionsdarstellungen', 'ar' => '05 · Augmented Reality', 'websites' => '06 · 3D-Websites',
	'extra' => '07 · Branchen-Extra', 'konzept' => '08 · Konzeptvisualisierung',
];
const AD3D_SITE = 'https://digital-3d.de';
const AD3D_MATERIALS = ['eiche' => 'Eiche (Holz)', 'stahl' => 'Gebürsteter Stahl', 'keramik' => 'Weiße Keramik', 'beton' => 'Sichtbeton', 'chrom' => 'Chrom', 'lack' => 'Farblack', 'neutral' => 'Neutral weiß'];

/* ---------------------------------------------------------------- post types */
add_action('init', function () {
	register_post_type('ad3d_branche', [
		'labels' => ['name' => 'Branchen', 'singular_name' => 'Branche', 'add_new_item' => 'Neue Branche', 'edit_item' => 'Branche bearbeiten'],
		'public' => false, 'show_ui' => true, 'show_in_menu' => true, 'menu_icon' => 'dashicons-screenoptions', 'menu_position' => 20,
		'supports' => ['title', 'page-attributes'], 'hierarchical' => false,
	]);
	register_post_type('ad3d_anfrage', [
		'labels' => ['name' => 'Anfragen', 'singular_name' => 'Anfrage'],
		'public' => false, 'show_ui' => true, 'show_in_menu' => 'edit.php?post_type=ad3d_branche',
		'supports' => ['title', 'editor'], 'capabilities' => ['create_posts' => 'do_not_allow'], 'map_meta_cap' => true,
	]);
});

/* ---------------------------------------------------------------- defaults (the site's own content, shipped with the plugin) */
function ad3d_defaults() {
	static $d = null;
	if ($d === null) {
		$file = __DIR__ . '/content.json';
		$d = file_exists($file) ? (json_decode(file_get_contents($file), true) ?: []) : [];
	}
	return $d;
}
/** default content of a branch (by slug); a new branch gets the first branch as template */
function ad3d_branch_default($slug) {
	$all = ad3d_defaults()['branches'] ?? [];
	$hit = null;
	foreach ($all as $b) if (($b['slug'] ?? '') === $slug) { $hit = $b; break; }
	if (!$hit) $hit = $all[0] ?? [];
	unset($hit['name'], $hit['slug']);
	return $hit;
}

/* ---------------------------------------------------------------- generic editor: every field of the content becomes a form field */
const AD3D_LABELS = [
	'short' => 'Kurzname (Branchenleiste)', 'material' => 'Würfel-Material', 'materialLabel' => 'Material-Bezeichnung', 'demo' => 'Demo-Modell (technisch)',
	'theme' => 'Farben Startseite (Würfel)', 'pageTheme' => 'Farben Branchenseite', 'bg' => 'Hintergrund', 'ink' => 'Schrift', 'accent' => 'Akzent', 'accentInk' => 'Schrift auf Akzent',
	'font' => 'Schrift der Überschriften („serif“ = Serifenschrift, leer = Standard)',
	'extra' => 'Branchen-Extra (Würfel 07)', 'cube' => 'Würfel-Name', 'slug' => 'URL-Slug', 'kurz' => 'Kurzbeschreibung',
	'hero' => 'Hero (Seitenanfang)', 'kicker' => 'Kleine Zeile über der Überschrift', 'headline' => 'Überschrift', 'lead' => 'Einleitung', 'highlight' => 'Hervorgehobener Teil der Einleitung (genau wie im Text)',
	'statement' => 'Kurzaussage', 'proof' => 'Vorteile (eine Zeile je Vorteil)', 'image' => 'Bild', 'imageLabel' => 'Bildunterschrift',
	'ui' => 'Button- und Bildtexte', 'faq' => 'Häufige Fragen', 'q' => 'Frage', 'a' => 'Antwort',
	'sections' => 'Abschnitte', 'konfigurator' => '01 · 3D-Konfigurator', 'visualisierung' => '02 · 3D-Visualisierungen', 'fotomontage' => '03 · 3D-Fotomontagen',
	'explosion' => '04 · Explosionsdarstellungen', 'ar' => '05 · Augmented Reality', 'websites' => '06 · 3D-Websites', 'konzept' => '08 · Konzeptvisualisierung',
	'text' => 'Text', 'options' => 'Ausführungen (eine Zeile je Ausführung)', 'images' => 'Bilder je Ausführung (eine Bild-URL je Zeile, gleiche Reihenfolge)',
	'formats' => 'Dateiformate (eine Zeile je Format)', 'labels' => 'Bauteil-Beschriftungen (eine Zeile je Bauteil)', 'points' => 'Punkte (eine Zeile je Punkt)',
	'imageBefore' => 'Bild vorher', 'imageAfter' => 'Bild nachher', 'scenes' => 'Szenen', 'label' => 'Bezeichnung',
	'kind' => 'Darstellung (technisch, nicht ändern)', 'model' => '3D-Modell (technisch, nicht ändern)', 'video' => 'Video (MP4, optional)',
	'web' => 'Website-Mockup', 'site' => 'Bild Website', 'social' => 'Bild Social Media', 'search' => 'Suchbegriff', 'domain' => 'Domain im Mockup',
	'cards' => 'Karussell-Karten', 'title' => 'Titel', 'path' => 'Kamerafahrt-Linie zeigen',
	'cta' => 'Abschluss (Call-to-Action)', 'chips' => 'Vorteile (eine Zeile je Vorteil)',
	'name' => 'Name', 'claim' => 'Headline Startseite', 'sub' => 'Unterzeile Startseite', 'email' => 'Kontakt-E-Mail',
	'trust' => 'Vertrauen (Abschluss jeder Branchenseite)', 'person' => 'Person / Zitat', 'initials' => 'Initialen', 'role' => 'Rolle', 'quote' => 'Zitat', 'photo' => 'Foto',
	'steps' => 'Ablauf-Schritte', 'pilot' => 'Pilotprogramm', 'free' => 'Freie Plätze', 'total' => 'Plätze gesamt', 'facts' => 'Fakten', 'value' => 'Wert',
	'subject' => 'Produktbezeichnung', 'pickerLabel' => 'Beschriftung Farbauswahl', 'roomInsert' => 'Button „einsetzen“', 'roomEmpty' => 'Button „leer zeigen“',
	'roomBefore' => 'Alt-Text Foto vorher', 'roomAfter' => 'Alt-Text Foto nachher', 'roomPill' => 'Hinweis am Foto', 'arAlt' => 'Alt-Text AR-Bild', 'arOpen' => 'AR-Button',
	'arModalTitle' => 'AR-Fenster Titel', 'arModalText' => 'AR-Fenster Text', 'browserHero' => 'Text im Website-Mockup', 'serpTitle' => 'Titel im Google-Treffer',
	'placeholder' => 'Platzhalter im Anfrage-Formular', 'variantsChip' => 'Chip neben der Farbauswahl', 'compareBefore' => 'Vergleich links', 'compareAfter' => 'Vergleich rechts', 'konzeptChips' => 'Chips Konzept-Abschnitt (eine Zeile je Chip)',
];
const AD3D_LONG = ['text', 'lead', 'a', 'quote', 'statement', 'arModalText', 'kurz'];

function ad3d_is_list($a) { return is_array($a) && ($a === [] || array_keys($a) === range(0, count($a) - 1)); }
function ad3d_label($k) { return AD3D_LABELS[$k] ?? (is_int($k) ? '#' . ($k + 1) : $k); }
function ad3d_kind($key, $schema) {
	if (is_bool($schema)) return 'bool';
	if (is_int($schema) || is_float($schema)) return 'number';
	if (is_array($schema)) {
		if (!ad3d_is_list($schema)) return 'object';
		if ($schema && is_array($schema[0])) return 'objects';
		return 'lines';
	}
	$s = (string) $schema;
	if (preg_match('/^#[0-9a-f]{6}$/i', $s)) return 'color';
	if (preg_match('~^(https?://|/)(media|models|img|wp-content)?.*\.(webp|png|jpe?g|avif|gif|svg|glb|usdz|mp4)$~i', $s) || in_array($key, ['image', 'imageBefore', 'imageAfter', 'site', 'social', 'photo', 'video'], true)) return 'media';
	if (in_array($key, AD3D_LONG, true) || strlen($s) > 90) return 'textarea';
	return 'text';
}

function ad3d_render($name, $key, $value, $schema, $depth = 0) {
	$kind = ad3d_kind($key, $schema);
	$label = esc_html(ad3d_label($key));
	$id = esc_attr(trim(preg_replace('/[^a-z0-9]+/i', '_', $name), '_'));
	if ($kind === 'object') {
		$value = is_array($value) ? $value : [];
		$keys = array_unique(array_merge(array_keys($schema), array_keys($value)));
		if ($depth === 0) {   // content first, technical settings last
			$order = ['hero', 'sections', 'faq', 'cta', 'ui', 'extra', 'short', 'pageTheme', 'theme', 'font', 'material', 'materialLabel', 'demo', 'name', 'claim', 'sub', 'email', 'trust'];
			usort($keys, fn($a, $b) => (array_search($a, $order, true) === false ? 99 : array_search($a, $order, true)) <=> (array_search($b, $order, true) === false ? 99 : array_search($b, $order, true)));
		}
		echo $depth ? '<details class="ad3d-sec"' . ($depth > 1 ? '' : '') . '><summary>' . $label . '</summary>' : '';
		echo '<div class="ad3d-grid">';
		foreach ($keys as $k) ad3d_render($name . '[' . $k . ']', $k, $value[$k] ?? null, $schema[$k] ?? ($value[$k] ?? ''), $depth + 1);
		echo '</div>' . ($depth ? '</details>' : '');
		return;
	}
	if ($kind === 'objects') {
		$value = is_array($value) ? $value : (is_array($schema) ? $schema : []);
		$tpl = array_map(fn($v) => is_bool($v) ? false : (is_array($v) ? [] : (is_int($v) ? 0 : '')), $schema[0]);
		echo '<details class="ad3d-sec"><summary>' . $label . ' (' . count($value) . ')</summary>';
		foreach (array_merge($value, [$tpl]) as $i => $item) {
			$new = $i === count($value);
			echo '<fieldset class="ad3d-item"><legend>' . ($new ? '+ Neuer Eintrag' : '#' . ($i + 1)) . '</legend><div class="ad3d-grid">';
			foreach (array_keys($schema[0]) as $k) ad3d_render($name . "[$i][$k]", $k, $item[$k] ?? $tpl[$k], $schema[0][$k], $depth + 2);
			echo '</div>' . ($new ? '' : '<label class="ad3d-del"><input type="checkbox" name="' . esc_attr($name . "[$i][_del]") . '" value="1"> Eintrag entfernen</label>') . '</fieldset>';
		}
		echo '</details>';
		return;
	}
	$wide = in_array($kind, ['textarea', 'lines', 'media'], true) ? ' ad3d-wide' : '';
	echo '<p class="ad3d-f' . $wide . '"><label for="' . $id . '"><strong>' . $label . '</strong></label><br>';
	switch ($kind) {
		case 'lines':
			$v = implode("\n", array_map('strval', is_array($value) ? $value : ($schema ?: [])));
			echo '<textarea id="' . $id . '" name="' . esc_attr($name) . '" rows="' . max(2, min(8, substr_count($v, "\n") + 2)) . '" class="widefat">' . esc_textarea($v) . '</textarea>';
			break;
		case 'textarea':
			echo '<textarea id="' . $id . '" name="' . esc_attr($name) . '" rows="3" class="widefat">' . esc_textarea((string) ($value ?? $schema)) . '</textarea>';
			break;
		case 'media':
			$v = (string) ($value ?? $schema);
			$src = $v && preg_match('/\.(webp|png|jpe?g|avif|gif|svg)$/i', $v) ? (str_starts_with($v, '/') ? AD3D_SITE . $v : $v) : '';
			echo '<span class="ad3d-media">' . ($src ? '<img src="' . esc_url($src) . '" alt="">' : '') . '<input id="' . $id . '" type="text" name="' . esc_attr($name) . '" value="' . esc_attr($v) . '" class="widefat"> <button type="button" class="button ad3d-pick">Mediathek</button></span>';
			break;
		case 'bool':
			echo '<input type="hidden" name="' . esc_attr($name) . '" value="0"><input id="' . $id . '" type="checkbox" name="' . esc_attr($name) . '" value="1"' . checked((bool) ($value ?? $schema), true, false) . '>';
			break;
		case 'number':
			echo '<input id="' . $id . '" type="number" name="' . esc_attr($name) . '" value="' . esc_attr((string) ($value ?? $schema)) . '">';
			break;
		case 'color':
			echo '<input id="' . $id . '" type="color" name="' . esc_attr($name) . '" value="' . esc_attr((string) ($value ?? $schema)) . '">';
			break;
		default:
			echo '<input id="' . $id . '" type="text" name="' . esc_attr($name) . '" value="' . esc_attr((string) ($value ?? $schema)) . '" class="widefat">';
	}
	echo '</p>';
}

function ad3d_parse($in, $key, $schema) {
	switch (ad3d_kind($key, $schema)) {
		case 'object':
			$in = is_array($in) ? $in : [];
			$out = [];
			foreach (array_unique(array_merge(array_keys($schema), array_keys($in))) as $k) {
				if ($k === '_del') continue;
				$out[$k] = ad3d_parse($in[$k] ?? null, $k, $schema[$k] ?? '');
			}
			return $out;
		case 'objects':
			$out = [];
			foreach ((is_array($in) ? $in : []) as $item) {
				if (!is_array($item) || !empty($item['_del'])) continue;
				$v = ad3d_parse($item, null, $schema[0]);
				$filled = array_filter($v, fn($x) => $x !== '' && $x !== [] && $x !== false && $x !== 0);
				if ($filled) $out[] = $v;
			}
			return $out;
		case 'lines':
			return array_values(array_filter(array_map('trim', preg_split('/\r?\n/', sanitize_textarea_field((string) $in))), 'strlen'));
		case 'bool':
			return !empty($in);
		case 'number':
			return is_float($schema) ? (float) $in : (int) $in;
		case 'color':
			return sanitize_hex_color((string) $in) ?: '';
		case 'media':
			$v = trim((string) $in);
			return str_starts_with($v, '/') ? sanitize_text_field($v) : esc_url_raw($v);
		case 'textarea':
			return sanitize_textarea_field((string) $in);
		default:
			return sanitize_text_field((string) $in);
	}
}

/* ---------------------------------------------------------------- branch meta box */
add_action('add_meta_boxes', function () {
	add_meta_box('ad3d_branche_box', 'Inhalte dieser Branche', 'ad3d_branche_box', 'ad3d_branche', 'normal', 'high');
	add_meta_box('ad3d_anfrage_box', 'Anfrage', 'ad3d_anfrage_box', 'ad3d_anfrage', 'normal', 'high');
});

function ad3d_get($id) {
	$d = get_post_meta($id, '_ad3d', true);
	return is_array($d) ? $d : [];
}

const AD3D_STYLE = '<style>
.ad3d-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px}.ad3d-wide{grid-column:1/-1}
.ad3d-sec{grid-column:1/-1;border:1px solid #dcdcde;border-radius:8px;padding:4px 14px;margin:12px 0;background:#fff}.ad3d-sec>summary{cursor:pointer;font-weight:600;padding:10px 0}
.ad3d-sec .ad3d-sec{background:#f6f7f7}.ad3d-item{border:1px dashed #c3c4c7;border-radius:6px;padding:6px 12px;margin:10px 0}.ad3d-item legend{font-weight:600;padding:0 6px}
.ad3d-del{display:block;margin:0 0 8px;color:#b32d2e}.ad3d-media{display:flex;gap:8px;align-items:center}.ad3d-media img{width:56px;height:42px;object-fit:cover;border-radius:4px;background:#eee;flex:none}
.ad3d-f{margin:8px 0 10px}.ad3d-f textarea{font-family:inherit}
</style>';

function ad3d_branche_box($post) {
	wp_nonce_field('ad3d_save', 'ad3d_nonce');
	$default = ad3d_branch_default($post->post_name);
	$d = ad3d_get($post->ID) ?: $default;
	echo AD3D_STYLE;
	echo '<p class="description">Alle Texte und Bilder dieser Branchenseite. Der Slug (URL) ist der Permalink-Name dieses Eintrags, z. B. <code>schreiner</code>. Leere Felder übernimmt die Website aus ihren Standardinhalten. Bilder: URL einfügen oder über „Mediathek“ wählen.</p>';
	ad3d_render('ad3d', null, $d, $default ?: $d, 0);
	echo '<p><label><input type="checkbox" name="ad3d_reset" value="1"> Beim Speichern alle Inhalte dieser Branche auf die Standardinhalte der Website zurücksetzen</label></p>';
}

add_action('save_post_ad3d_branche', function ($id) {
	if (!isset($_POST['ad3d_nonce']) || !wp_verify_nonce($_POST['ad3d_nonce'], 'ad3d_save')) return;
	if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) return;
	if (!current_user_can('edit_post', $id)) return;
	$default = ad3d_branch_default(get_post_field('post_name', $id));
	if (!empty($_POST['ad3d_reset'])) { update_post_meta($id, '_ad3d', $default); return; }
	$in = wp_unslash($_POST['ad3d'] ?? []);
	update_post_meta($id, '_ad3d', ad3d_parse($in, null, $default ?: $in));
});

add_action('admin_enqueue_scripts', function ($hook) {
	$ok = (in_array($hook, ['post.php', 'post-new.php'], true) && get_post_type() === 'ad3d_branche') || str_contains($hook, 'ad3d-settings');
	if (!$ok) return;
	wp_enqueue_media();
	wp_add_inline_script('jquery-core', "jQuery(function($){\$(document).on('click','.ad3d-pick',function(e){e.preventDefault();var wrap=\$(this).closest('.ad3d-media');var input=wrap.find('input');var f=wp.media({title:'Datei wählen',multiple:false});f.on('select',function(){var u=f.state().get('selection').first().toJSON().url;input.val(u);var img=wrap.find('img');if(!img.length){img=\$('<img alt=\"\">').prependTo(wrap);}img.attr('src',u);});f.open();});});");
});

/* ---------------------------------------------------------------- settings page */
add_action('admin_menu', function () {
	add_submenu_page('edit.php?post_type=ad3d_branche', 'Website & Leistungen', 'Website & Leistungen', 'manage_options', 'ad3d-settings', 'ad3d_settings_page');
});

function ad3d_settings_page() {
	$def = ad3d_defaults();
	if (isset($_POST['ad3d_settings']) && check_admin_referer('ad3d_settings')) {
		$in = wp_unslash($_POST['ad3d_settings']);
		update_option('ad3d_site', ad3d_parse($in['site'] ?? [], null, $def['site'] ?? []));
		update_option('ad3d_services', ad3d_parse($in['services'] ?? [], 'services', $def['services'] ?? []));
		update_option('ad3d_form_key', sanitize_text_field($in['form_key'] ?? ''));
		update_option('ad3d_notify', sanitize_email($in['notify'] ?? ''));
		echo '<div class="updated"><p>Gespeichert. Die Website übernimmt die Änderung innerhalb einer Minute.</p></div>';
	}
	echo AD3D_STYLE . '<div class="wrap"><h1>Website & Leistungen</h1><form method="post">';
	wp_nonce_field('ad3d_settings');
	echo '<h2>Website, Zitat und Ablauf</h2>';
	ad3d_render('ad3d_settings[site]', null, get_option('ad3d_site') ?: ($def['site'] ?? []), $def['site'] ?? [], 0);
	echo '<h2>Die 8 Leistungen</h2><p class="description">Leistung 07 heißt je Branche anders – Name und Slug stehen in der jeweiligen Branche.</p>';
	ad3d_render('ad3d_settings[services]', 'services', get_option('ad3d_services') ?: ($def['services'] ?? []), $def['services'] ?? [], 1);
	echo '<h2>Anfrage-Formular (Archiv in WordPress)</h2>';
	ad3d_field('ad3d_settings[notify]', 'Benachrichtigung an', get_option('ad3d_notify', get_option('admin_email')), 'email');
	ad3d_field('ad3d_settings[form_key]', 'Formular-Schlüssel (optional)', get_option('ad3d_form_key', ''), 'text', 'Wenn gesetzt, muss die Website denselben Wert als WP_FORM_KEY schicken.');
	submit_button('Speichern');
	echo '</form></div>';
}

function ad3d_field($name, $label, $value, $type = 'text', $help = '') {
	$id = esc_attr(str_replace(['[', ']'], '_', $name));
	echo '<p class="ad3d-f"><label for="' . $id . '"><strong>' . esc_html($label) . '</strong></label><br>';
	echo '<input id="' . $id . '" type="' . esc_attr($type) . '" name="' . esc_attr($name) . '" value="' . esc_attr($value) . '" class="regular-text">';
	if ($help) echo '<br><span class="description">' . esc_html($help) . '</span>';
	echo '</p>';
}

/* ---------------------------------------------------------------- REST */
add_action('rest_api_init', function () {
	register_rest_route('ad3d/v1', '/content', ['methods' => 'GET', 'permission_callback' => '__return_true', 'callback' => 'ad3d_rest_content']);
	register_rest_route('ad3d/v1', '/anfrage', ['methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => 'ad3d_rest_anfrage']);
});

function ad3d_rest_content() {
	$posts = get_posts(['post_type' => 'ad3d_branche', 'post_status' => 'publish', 'numberposts' => 50, 'orderby' => 'menu_order', 'order' => 'ASC']);
	$branches = [];
	foreach ($posts as $p) {
		$d = ad3d_get($p->ID);
		$d['slug'] = $p->post_name;
		$d['name'] = html_entity_decode(get_the_title($p), ENT_QUOTES | ENT_HTML5, 'UTF-8');
		$branches[] = $d;
	}
	$res = ['version' => (int) get_option('ad3d_data_version', 0), 'branches' => $branches];
	$site = get_option('ad3d_site');
	if ($site) $res['site'] = $site;
	$services = get_option('ad3d_services');
	if ($services) $res['services'] = $services;
	$r = rest_ensure_response($res);
	$r->header('Cache-Control', 'public, max-age=60');
	return $r;
}

function ad3d_rest_anfrage(WP_REST_Request $req) {
	$key = get_option('ad3d_form_key', '');
	if ($key && !hash_equals($key, (string) $req->get_header('x-ad3d-key'))) return new WP_Error('forbidden', 'Ungültiger Schlüssel', ['status' => 403]);
	$name = sanitize_text_field($req->get_param('name'));
	$email = sanitize_email($req->get_param('email'));
	if (!$name || !is_email($email)) return new WP_Error('invalid', 'Name und E-Mail fehlen', ['status' => 400]);
	// simple rate limit: 5 requests per IP and 10 minutes
	$ip = md5($_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '');
	$count = (int) get_transient("ad3d_rl_$ip");
	if ($count >= 5) return new WP_Error('rate', 'Zu viele Anfragen', ['status' => 429]);
	set_transient("ad3d_rl_$ip", $count + 1, 10 * MINUTE_IN_SECONDS);

	$branche = sanitize_title($req->get_param('branche'));
	$msg = sanitize_textarea_field($req->get_param('nachricht'));
	$id = wp_insert_post(['post_type' => 'ad3d_anfrage', 'post_status' => 'private', 'post_title' => "$name ($branche)", 'post_content' => $msg]);
	if (is_wp_error($id)) return $id;
	update_post_meta($id, '_ad3d_anfrage', ['name' => $name, 'email' => $email, 'branche' => $branche]);

	$file_url = '';
	$files = $req->get_file_params();
	if (!empty($files['datei']['name'])) {
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
		$_FILES['datei'] = $files['datei'];
		add_filter('upload_mimes', 'ad3d_mimes');
		$att = media_handle_upload('datei', $id, [], ['test_form' => false]);
		remove_filter('upload_mimes', 'ad3d_mimes');
		if (!is_wp_error($att)) { $file_url = wp_get_attachment_url($att); update_post_meta($id, '_ad3d_file', $file_url); }
	}
	$to = get_option('ad3d_notify', get_option('admin_email'));
	wp_mail($to, "Neue 3D-Anfrage: $name ($branche)", "Name: $name\nE-Mail: $email\nBranche: $branche\n\n$msg\n\nDatei: $file_url\n\n" . admin_url("post.php?post=$id&action=edit"), ["Reply-To: $name <$email>"]);
	return ['ok' => true];
}

function ad3d_mimes($m) {
	return array_merge($m, ['skp' => 'application/octet-stream', 'dwg' => 'application/acad', 'step|stp' => 'application/step', 'zip' => 'application/zip']);
}

function ad3d_anfrage_box($post) {
	$a = get_post_meta($post->ID, '_ad3d_anfrage', true) ?: [];
	$f = get_post_meta($post->ID, '_ad3d_file', true);
	printf('<p><strong>%s</strong> – <a href="mailto:%2$s">%2$s</a><br>Branche: %s</p>', esc_html($a['name'] ?? ''), esc_attr($a['email'] ?? ''), esc_html($a['branche'] ?? ''));
	if ($f) printf('<p><a class="button" href="%s" target="_blank" rel="noopener">Datei öffnen</a></p>', esc_url($f));
}

/* ---------------------------------------------------------------- CORS for the Astro site */
add_action('rest_api_init', function () {
	remove_filter('rest_pre_serve_request', 'rest_send_cors_headers');
	add_filter('rest_pre_serve_request', function ($value) {
		header('Access-Control-Allow-Origin: *');
		header('Access-Control-Allow-Headers: Content-Type, x-ad3d-key');
		return $value;
	});
}, 15);

/* ---------------------------------------------------------------- seed on activation */
/* ---------------------------------------------------------------- data upgrade
 * Version 0.1 seeded a shorter data set (old name, claim, no quote, branches without page texts).
 * Once per data version: replace only those old seeds with the current website content, keep anything already edited in the new format. */
const AD3D_DATA_VERSION = 4;
function ad3d_upgrade_data() {
	if ((int) get_option('ad3d_data_version', 0) >= AD3D_DATA_VERSION) return;
	$data = ad3d_defaults();
	if (!$data) return;
	$site = get_option('ad3d_site');
	if (!is_array($site) || empty($site['trust'])) update_option('ad3d_site', $data['site']);
	$services = get_option('ad3d_services');
	if (!is_array($services) || count($services) < count($data['services'] ?? [])) update_option('ad3d_services', $data['services']);
	foreach ($data['branches'] ?? [] as $i => $b) {
		$slug = $b['slug']; $name = $b['name'];
		unset($b['name'], $b['slug']);
		$post = get_page_by_path($slug, OBJECT, 'ad3d_branche');
		if (!$post) {
			$id = wp_insert_post(['post_type' => 'ad3d_branche', 'post_status' => 'publish', 'post_title' => $name, 'post_name' => $slug, 'menu_order' => $i]);
			if (!is_wp_error($id)) update_post_meta($id, '_ad3d', $b);
			continue;
		}
		$meta = get_post_meta($post->ID, '_ad3d', true);
		if (!is_array($meta) || empty($meta['hero'])) update_post_meta($post->ID, '_ad3d', $b);
	}
	// version 4: texts the website improved (answer-first leads, summaries) replace untouched copies of the old default
	$prev_file = __DIR__ . '/content.prev.json';
	$prev = file_exists($prev_file) ? (json_decode(file_get_contents($prev_file), true) ?: []) : [];
	if ($prev) {
		$site = get_option('ad3d_site');
		if (is_array($site)) update_option('ad3d_site', ad3d_refresh($site, $prev['site'] ?? null, $data['site'] ?? null));
		foreach ($data['branches'] ?? [] as $b) {
			$post = get_page_by_path($b['slug'], OBJECT, 'ad3d_branche');
			if (!$post) continue;
			$old = null;
			foreach ($prev['branches'] ?? [] as $pb) if (($pb['slug'] ?? '') === $b['slug']) { $old = $pb; break; }
			unset($b['name'], $b['slug']);
			if (is_array($old)) unset($old['name'], $old['slug']);
			$meta = get_post_meta($post->ID, '_ad3d', true);
			if (is_array($meta)) update_post_meta($post->ID, '_ad3d', ad3d_refresh($meta, $old, $b));
		}
	}
	update_option('ad3d_data_version', AD3D_DATA_VERSION);
}
/** A stored value that still equals the old default was never edited: take the new default. Edited values stay. */
function ad3d_refresh($stored, $prev, $new) {
	if ($prev !== null && $stored == $prev) return $new ?? $stored;
	if (is_array($stored) && is_array($new) && array_keys($new) !== range(0, count($new) - 1)) {
		foreach ($new as $k => $v) {
			if (!array_key_exists($k, $stored)) { $stored[$k] = $v; continue; }
			$stored[$k] = ad3d_refresh($stored[$k], is_array($prev) ? ($prev[$k] ?? null) : null, $v);
		}
	}
	return $stored;
}
add_action('admin_init', 'ad3d_upgrade_data');

register_activation_hook(__FILE__, function () {
	$file = __DIR__ . '/content.json';
	if (!file_exists($file)) return;
	$data = json_decode(file_get_contents($file), true);
	if (!$data) return;
	if (!get_option('ad3d_site')) update_option('ad3d_site', $data['site']);
	if (!get_option('ad3d_services')) update_option('ad3d_services', $data['services']);
	foreach ($data['branches'] as $i => $b) {
		if (get_page_by_path($b['slug'], OBJECT, 'ad3d_branche')) continue;   // keep branches that already exist
		$id = wp_insert_post(['post_type' => 'ad3d_branche', 'post_status' => 'publish', 'post_title' => $b['name'], 'post_name' => $b['slug'], 'menu_order' => $i]);
		if (is_wp_error($id)) continue;
		unset($b['name'], $b['slug']);
		update_post_meta($id, '_ad3d', $b);
	}
});
