<?php
/**
 * Plugin Name: AD 3D – Inhalte
 * Description: Branchen, Leistungen und Anfragen für die Astro-3D-Website. Liefert alles über /wp-json/ad3d/v1/content.
 * Version: 0.1.0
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

/* ---------------------------------------------------------------- branch meta box */
add_action('add_meta_boxes', function () {
	add_meta_box('ad3d_branche_box', 'Branche – Einstellungen & Abschnitte', 'ad3d_branche_box', 'ad3d_branche', 'normal', 'high');
	add_meta_box('ad3d_anfrage_box', 'Anfrage', 'ad3d_anfrage_box', 'ad3d_anfrage', 'normal', 'high');
});

function ad3d_get($id) {
	$d = get_post_meta($id, '_ad3d', true);
	return is_array($d) ? $d : [];
}

function ad3d_field($name, $label, $value, $type = 'text', $help = '') {
	$id = esc_attr(str_replace(['[', ']'], '_', $name));
	echo '<p class="ad3d-f"><label for="' . $id . '"><strong>' . esc_html($label) . '</strong></label><br>';
	if ($type === 'textarea') {
		echo '<textarea id="' . $id . '" name="' . esc_attr($name) . '" rows="3" class="widefat">' . esc_textarea($value) . '</textarea>';
	} elseif ($type === 'media') {
		echo '<span class="ad3d-media"><input id="' . $id . '" type="url" name="' . esc_attr($name) . '" value="' . esc_attr($value) . '" class="regular-text"> <button type="button" class="button ad3d-pick">Mediathek</button></span>';
	} else {
		echo '<input id="' . $id . '" type="' . esc_attr($type) . '" name="' . esc_attr($name) . '" value="' . esc_attr($value) . '" class="' . ($type === 'color' ? '' : 'widefat') . '">';
	}
	if ($help) echo '<br><span class="description">' . esc_html($help) . '</span>';
	echo '</p>';
}

function ad3d_branche_box($post) {
	wp_nonce_field('ad3d_save', 'ad3d_nonce');
	$d = ad3d_get($post->ID);
	$t = $d['theme'] ?? [];
	echo '<style>.ad3d-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px}.ad3d-sec{border:1px solid #dcdcde;border-radius:6px;padding:4px 14px;margin:14px 0}.ad3d-sec summary{cursor:pointer;font-weight:600;padding:8px 0}</style>';
	echo '<p class="description">Der Slug der Branche (URL) ist der Permalink-Name dieses Eintrags, z. B. <code>schreiner</code>. Die Reihenfolge steuern Sie über „Reihenfolge“ rechts.</p>';
	echo '<div class="ad3d-grid">';
	ad3d_field('ad3d[short]', 'Kurzname (Branchenleiste)', $d['short'] ?? '');
	echo '<p class="ad3d-f"><label><strong>Würfel-Material</strong></label><br><select name="ad3d[material]">';
	foreach (AD3D_MATERIALS as $k => $l) echo '<option value="' . esc_attr($k) . '"' . selected($d['material'] ?? '', $k, false) . '>' . esc_html($l) . '</option>';
	echo '</select></p>';
	ad3d_field('ad3d[materialLabel]', 'Material-Bezeichnung', $d['materialLabel'] ?? '');
	echo '<p class="ad3d-f"><label><strong>Demo-Modell</strong></label><br><select name="ad3d[demo]">';
	foreach (['sideboard' => 'Sideboard (Möbel)', 'produkt' => 'Technisches Produkt'] as $k => $l) echo '<option value="' . esc_attr($k) . '"' . selected($d['demo'] ?? '', $k, false) . '>' . esc_html($l) . '</option>';
	echo '</select></p>';
	ad3d_field('ad3d[theme][bg]', 'Hintergrund', $t['bg'] ?? '#F3EFE7', 'color');
	ad3d_field('ad3d[theme][ink]', 'Schrift', $t['ink'] ?? '#1B1A17', 'color');
	ad3d_field('ad3d[theme][accent]', 'Akzent', $t['accent'] ?? '#1F3A2E', 'color');
	ad3d_field('ad3d[theme][accentInk]', 'Schrift auf Akzent', $t['accentInk'] ?? '#F3EFE7', 'color');
	echo '</div><hr><h3>Branchen-Extra (Würfel 07)</h3><div class="ad3d-grid">';
	ad3d_field('ad3d[extra][cube]', 'Würfel-Name', $d['extra']['cube'] ?? '', 'text', 'z. B. 3D-Animationen');
	ad3d_field('ad3d[extra][slug]', 'URL-Slug', $d['extra']['slug'] ?? '', 'text', 'z. B. 3d-animationen');
	echo '</div>';
	ad3d_field('ad3d[extra][kurz]', 'Kurzbeschreibung', $d['extra']['kurz'] ?? '');
	foreach (AD3D_KEYS as $k) {
		$s = $d['sections'][$k] ?? [];
		$list = implode(', ', $s['options'] ?? $s['formats'] ?? $s['labels'] ?? $s['points'] ?? []);
		echo '<details class="ad3d-sec"><summary>' . esc_html(AD3D_KEY_LABELS[$k]) . ' – ' . esc_html($s['headline'] ?? '') . '</summary>';
		ad3d_field("ad3d[sections][$k][headline]", 'Überschrift', $s['headline'] ?? '');
		ad3d_field("ad3d[sections][$k][text]", 'Text', $s['text'] ?? '', 'textarea');
		$listLabel = ['konfigurator' => 'Ausführungen (4, mit Komma)', 'visualisierung' => 'Dateiformate (mit Komma)', 'explosion' => 'Bauteil-Beschriftungen (3, mit Komma)', 'websites' => 'Punkte (3, mit Komma)'][$k] ?? '';
		if ($listLabel) ad3d_field("ad3d[sections][$k][list]", $listLabel, $list);
		if (in_array($k, ['visualisierung', 'fotomontage'], true)) {
			ad3d_field("ad3d[sections][$k][imageBefore]", 'Bild vorher (z. B. CAD oder Kundenfoto)', $s['imageBefore'] ?? '', 'media');
			ad3d_field("ad3d[sections][$k][imageAfter]", 'Bild nachher (Rendering)', $s['imageAfter'] ?? '', 'media');
		}
		if ($k === 'extra') ad3d_field("ad3d[sections][$k][video]", 'Video (MP4, optional)', $s['video'] ?? '', 'media');
		if ($k === 'ar') ad3d_field("ad3d[sections][$k][model]", 'AR-Modell (USDZ für iPhone / GLB)', $s['model'] ?? '', 'media');
		echo '</details>';
	}
	echo '<hr><h3>Abschluss (Call-to-Action)</h3>';
	ad3d_field('ad3d[cta][headline]', 'Überschrift', $d['cta']['headline'] ?? '');
	ad3d_field('ad3d[cta][chips]', 'Vertrauens-Chips (mit Komma)', implode(', ', $d['cta']['chips'] ?? []));
}

add_action('save_post_ad3d_branche', function ($id) {
	if (!isset($_POST['ad3d_nonce']) || !wp_verify_nonce($_POST['ad3d_nonce'], 'ad3d_save')) return;
	if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) return;
	if (!current_user_can('edit_post', $id)) return;
	$in = wp_unslash($_POST['ad3d'] ?? []);
	$listKey = ['konfigurator' => 'options', 'visualisierung' => 'formats', 'explosion' => 'labels', 'websites' => 'points'];
	$out = [
		'short' => sanitize_text_field($in['short'] ?? ''),
		'material' => array_key_exists($in['material'] ?? '', AD3D_MATERIALS) ? $in['material'] : 'neutral',
		'materialLabel' => sanitize_text_field($in['materialLabel'] ?? ''),
		'demo' => ($in['demo'] ?? '') === 'sideboard' ? 'sideboard' : 'produkt',
		'theme' => array_map('sanitize_hex_color', array_intersect_key($in['theme'] ?? [], array_flip(['bg', 'ink', 'accent', 'accentInk']))),
		'extra' => [
			'cube' => sanitize_text_field($in['extra']['cube'] ?? ''),
			'slug' => sanitize_title($in['extra']['slug'] ?? ''),
			'kurz' => sanitize_text_field($in['extra']['kurz'] ?? ''),
		],
		'sections' => [],
		'cta' => [
			'headline' => sanitize_text_field($in['cta']['headline'] ?? ''),
			'chips' => ad3d_list($in['cta']['chips'] ?? ''),
		],
	];
	foreach (AD3D_KEYS as $k) {
		$s = $in['sections'][$k] ?? [];
		$sec = ['headline' => sanitize_text_field($s['headline'] ?? ''), 'text' => sanitize_textarea_field($s['text'] ?? '')];
		if (isset($listKey[$k])) $sec[$listKey[$k]] = ad3d_list($s['list'] ?? '');
		foreach (['imageBefore', 'imageAfter', 'video', 'model'] as $u) if (!empty($s[$u])) $sec[$u] = esc_url_raw($s[$u]);
		$out['sections'][$k] = $sec;
	}
	update_post_meta($id, '_ad3d', $out);
});

function ad3d_list($str) {
	return array_values(array_filter(array_map('trim', explode(',', sanitize_text_field($str)))));
}

add_action('admin_enqueue_scripts', function ($hook) {
	if (!in_array($hook, ['post.php', 'post-new.php'], true) || get_post_type() !== 'ad3d_branche') return;
	wp_enqueue_media();
	wp_add_inline_script('jquery-core', "jQuery(function($){\$(document).on('click','.ad3d-pick',function(e){e.preventDefault();var input=\$(this).siblings('input');var f=wp.media({title:'Datei wählen',multiple:false});f.on('select',function(){input.val(f.state().get('selection').first().toJSON().url);});f.open();});});");
});

/* ---------------------------------------------------------------- settings page */
add_action('admin_menu', function () {
	add_submenu_page('edit.php?post_type=ad3d_branche', 'Website & Leistungen', 'Website & Leistungen', 'manage_options', 'ad3d-settings', 'ad3d_settings_page');
});

function ad3d_settings_page() {
	if (isset($_POST['ad3d_settings']) && check_admin_referer('ad3d_settings')) {
		$in = wp_unslash($_POST['ad3d_settings']);
		update_option('ad3d_site', array_map('sanitize_text_field', $in['site'] ?? []));
		$services = [];
		foreach (AD3D_KEYS as $k) {
			$s = $in['services'][$k] ?? [];
			$services[] = ['key' => $k, 'slug' => $k === 'extra' ? 'extra' : sanitize_title($s['slug'] ?? $k), 'cube' => sanitize_text_field($s['cube'] ?? ''), 'kurz' => sanitize_text_field($s['kurz'] ?? '')];
		}
		update_option('ad3d_services', $services);
		update_option('ad3d_form_key', sanitize_text_field($in['form_key'] ?? ''));
		update_option('ad3d_notify', sanitize_email($in['notify'] ?? ''));
		echo '<div class="updated"><p>Gespeichert.</p></div>';
	}
	$site = get_option('ad3d_site', []);
	$services = get_option('ad3d_services', []);
	echo '<div class="wrap"><h1>Website & Leistungen</h1><form method="post">';
	wp_nonce_field('ad3d_settings');
	echo '<h2>Startseite</h2>';
	ad3d_field('ad3d_settings[site][name]', 'Name / Logo-Text', $site['name'] ?? '');
	ad3d_field('ad3d_settings[site][claim]', 'Headline', $site['claim'] ?? '');
	ad3d_field('ad3d_settings[site][sub]', 'Unterzeile', $site['sub'] ?? '');
	ad3d_field('ad3d_settings[site][email]', 'Kontakt-E-Mail', $site['email'] ?? '', 'email');
	echo '<h2>Die 8 Würfel</h2><p class="description">Würfel 07 ist das Branchen-Extra – Name und Slug kommen aus der jeweiligen Branche.</p><table class="widefat striped"><thead><tr><th>Nr.</th><th>Würfel-Name</th><th>URL-Slug</th><th>Kurzbeschreibung</th></tr></thead><tbody>';
	foreach (AD3D_KEYS as $i => $k) {
		$s = $services[$i] ?? [];
		printf('<tr><td>%s</td><td><input class="widefat" name="ad3d_settings[services][%s][cube]" value="%s"></td><td><input class="widefat" name="ad3d_settings[services][%2$s][slug]" value="%s"%s></td><td><input class="widefat" name="ad3d_settings[services][%2$s][kurz]" value="%s"></td></tr>',
			esc_html(AD3D_KEY_LABELS[$k]), esc_attr($k), esc_attr($s['cube'] ?? ''), esc_attr($s['slug'] ?? ''), $k === 'extra' ? ' disabled' : '', esc_attr($s['kurz'] ?? ''));
	}
	echo '</tbody></table><h2>Anfrage-Formular</h2>';
	ad3d_field('ad3d_settings[notify]', 'Benachrichtigung an', get_option('ad3d_notify', get_option('admin_email')), 'email');
	ad3d_field('ad3d_settings[form_key]', 'Formular-Schlüssel (optional)', get_option('ad3d_form_key', ''), 'text', 'Wenn gesetzt, muss die Astro-Seite denselben Wert als WP_FORM_KEY schicken.');
	submit_button('Speichern');
	echo '</form></div>';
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
		$d['name'] = get_the_title($p);
		$branches[] = $d;
	}
	$res = ['branches' => $branches];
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
register_activation_hook(__FILE__, function () {
	$file = __DIR__ . '/content.json';
	if (!file_exists($file)) return;
	$data = json_decode(file_get_contents($file), true);
	if (!$data) return;
	if (!get_option('ad3d_site')) update_option('ad3d_site', $data['site']);
	if (!get_option('ad3d_services')) update_option('ad3d_services', $data['services']);
	$exists = get_posts(['post_type' => 'ad3d_branche', 'numberposts' => 1, 'post_status' => 'any']);
	if ($exists) return;
	foreach ($data['branches'] as $i => $b) {
		$id = wp_insert_post(['post_type' => 'ad3d_branche', 'post_status' => 'publish', 'post_title' => $b['name'], 'post_name' => $b['slug'], 'menu_order' => $i]);
		if (is_wp_error($id)) continue;
		unset($b['name'], $b['slug']);
		update_post_meta($id, '_ad3d', $b);
	}
});
