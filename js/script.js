// ⑮ いま画面に表示している本の一覧（名前をつけて保存するときに使う）
let currentBooks = [];
let currentKeyword = "";

// ⑰ マイ本棚の絞り込み条件（own："all"・"kau"・"katta"、yomu・yonda：この数以上、㉓ text：文字でさがす）
let filter = { own: "all", yomu: 0, yonda: 0, text: "" };
// ㉓ さがすの「マイ本棚にある本」に使っているキーワード
let mineKeyword = "";
// ⑳ マイ本棚にいま表示している本の一覧（本棚でステータスを変えるときに使う）
let shelfBooks = [];

// ===== ㉒ ローカルストレージの読み書き =====
// 同じサイト（github.io）の別のアプリとデータが混ざらないように、保存名の頭に "bookfinder." を付ける
const STORE_PREFIX = "bookfinder.";

// 読み込む（ないときや壊れているときは fallback を返す）
function storeGet(name, fallback){
    try {
        const value = JSON.parse(localStorage.getItem(STORE_PREFIX + name));
        return value === null ? fallback : value;
    } catch (e) {
        return fallback;
    }
}

// 書き込む
function storeSet(name, value){
    localStorage.setItem(STORE_PREFIX + name, JSON.stringify(value));
}

// 前置きなしで保存していたころのデータを、一度だけ新しい保存名に写す
// （このアプリのデータらしい形のときだけ写す。元のデータは別のアプリのものかもしれないので消さない）
function migrateStorage(){
    if (localStorage.getItem(STORE_PREFIX + "migrated")) return;
    function readOld(name){
        try { return JSON.parse(localStorage.getItem(name)); } catch (e) { return null; }
    }
    function copy(name, value, isValid){
        if (localStorage.getItem(STORE_PREFIX + name) === null && value !== null && isValid(value)) {
            storeSet(name, value);
        }
    }
    copy("status", readOld("status"), function(v){
        if (typeof v !== "object" || Array.isArray(v)) return false;
        for (const key in v) {
            const s = v[key];
            if (!s || typeof s !== "object" || !("katta" in s || "kau" in s || "yomu" in s || "yonda" in s)) return false;
        }
        return true;
    });
    copy("books", readOld("books"), function(v){
        return Array.isArray(v) && v.every(function(b){ return b && typeof b.title === "string"; });
    });
    copy("saved", readOld("saved"), function(v){
        return Array.isArray(v) && v.every(function(s){ return s && typeof s.name === "string" && Array.isArray(s.books); });
    });
    copy("recent", readOld("recent"), function(v){
        return Array.isArray(v) && v.every(function(k){ return typeof k === "string"; });
    });
    // keyword と total は JSON ではなく、そのままの文字で保存していた
    copy("keyword", localStorage.getItem("keyword"), function(){ return storeGet("books", null) !== null; });
    copy("total", Number(localStorage.getItem("total")) || null, function(){ return storeGet("books", null) !== null; });
    localStorage.setItem(STORE_PREFIX + "migrated", "1");
}
migrateStorage();

// ===== 共通の小さな関数 =====

// ⑲ API や利用者が入力した文字を HTML に入れるときは、タグとして動かないように置きかえる
function escapeHtml(str){
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// ⑲ alert のかわりに、画面の下に少しだけお知らせを出す
let toastTimer = null;
function showToast(msg){
    $("#toast").text(msg).addClass("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){
        $("#toast").removeClass("show");
    }, 2600);
}

// ⑲ 「さがす」と「マイ本棚」を切り替える
function switchView(view){
    $(".view_search").prop("hidden", view !== "search");
    $(".view_shelf").prop("hidden", view !== "shelf");
    $(".tab").each(function(){
        const on = $(this).attr("data-view") === view;
        $(this).toggleClass("on", on).attr("aria-pressed", on);
    });
    if (view === "shelf") {
        renderShelf();
        renderSaved();
    } else {
        // ⑳ マイ本棚で変えたステータスを、さがすの一覧にも反映する
        $("#list .status").each(function(){
            $(this).replaceWith(statusHtml(currentBooks[$(this).attr("data-index")], $(this).attr("data-index"), "search"));
        });
        refreshSearchDecorations();
        renderMine(mineKeyword);
    }
}

$(".tab").on("click", function(){
    switchView($(this).attr("data-view"));
});

// ===== ⑯ 本ごとのステータス（カウ・カッタ・ヨンダ・ヨム）を保存する =====
// localStorage の "bookfinder.status" に { 本のキー: { kau: true/false, katta: true/false, yonda: 0〜5, yomu: 0〜5, book: 本の情報 } } の形で保存する
// ヨンダは星、ヨムは本のアイコンの数で5段階評価する
// （⑰ ステータスで検索したときに表に出せるよう、本の情報も一緒に保存する）

// 本を見分けるキー（GoogleBooks の ID。古い保存データで ID がない本はリンクや題名で代用）
function bookKey(book){
    return book.id || book.link || book.title;
}

// ステータス全体を読み込む（ないときは空のオブジェクト）
function loadStatus(){
    return storeGet("status", {});
}

// 古い形のデータをいまの形にそろえる（ヨンダがオンオフだったころのデータは、オンを星1つにする）
function normalizeStatus(status){
    if (typeof status.yonda === "boolean") {
        status.yonda = status.yonda ? 1 : 0;
    }
    // カウとカッタが両方オンの古いデータは、カッタ（もう買った）を残す
    if (status.kau && status.katta) {
        status.kau = false;
    }
    return status;
}

// 1冊分のステータスを読み込む（まだないときは初期値）
function getStatus(book){
    const status = loadStatus()[bookKey(book)];
    return status ? normalizeStatus(status) : { kau: false, katta: false, yonda: 0, yomu: 0 };
}

// 1冊分のステータスを保存する（すべてオフ・評価0なら削除する）
function setStatus(book, status){
    const all = loadStatus();
    if (!status.kau && !status.katta && status.yonda === 0 && status.yomu === 0) {
        delete all[bookKey(book)];
    } else {
        status.book = book;
        all[bookKey(book)] = status;
    }
    storeSet("status", all);
    updateShelfTotal();
}

// ⑰ 本の情報がない古いステータスに、表示した本の情報を補う
function fillStatusBooks(books){
    const all = loadStatus();
    let changed = false;
    for (let i = 0; i < books.length; i++){
        const s = all[bookKey(books[i])];
        if (s && !s.book) {
            s.book = books[i];
            changed = true;
        }
    }
    if (changed) {
        storeSet("status", all);
    }
}

// ステータスを付けた本（本の情報があるもの）をすべて取り出す
function statusList(){
    const all = loadStatus();
    const list = [];
    for (const key in all) {
        const s = normalizeStatus(all[key]);
        if (s.book) {
            list.push(s);
        }
    }
    return list;
}

// ⑲ タブの「マイ本棚 ○冊」を更新する
function updateShelfTotal(){
    $("#shelf_total").text(statusList().length + "冊");
}

// ===== ⑲ ステータス欄の部品 =====

// アイコンの形（SVG）。オンは塗りつぶし、オフは線だけにして、色だけに頼らず見分けられるようにする
const ICONS = {
    yomu:  '<path d="M2 5.5c2.5-1.2 6-1.2 10 1 4-2.2 7.5-2.2 10-1v13c-2.5-1.2-6-1.2-10 1-4-2.2-7.5-2.2-10-1z"/><path class="spine" d="M12 6.5v13"/>',
    yonda: '<path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/>'
};
const RATING_NAMES = { yomu: "ヨム", yonda: "ヨンダ" };

// 5段階評価のボタンを5つ作る（type は "yomu" か "yonda"）
function ratingButtons(type, value){
    let html = "";
    for (let n = 1; n <= 5; n++){
        const on = n <= value;
        html += '<button class="rate_btn rate_' + type + (on ? ' on' : '') + '" data-type="' + type + '" data-value="' + n + '"'
              + ' aria-label="' + RATING_NAMES[type] + ' ' + n + '" aria-pressed="' + on + '">'
              + '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[type] + '</svg></button>';
    }
    return html;
}

// 評価の数を文字にする
function ratingText(value){
    return value > 0 ? value + " / 5" : "未評価";
}

// 入手の状況（なし・カウ・カッタ）を1つの値にする
function ownOf(s){
    if (s.katta) return "katta";
    if (s.kau) return "kau";
    return "";
}

// ステータス欄の HTML を作る
// （⑳ list は "search"（さがすの一覧）か "shelf"（マイ本棚の一覧）。どちらの一覧の何番目の本かを覚えておく）
function statusHtml(book, index, list){
    const s = getStatus(book);
    const own = ownOf(s);
    const segs = [
        { value: "",      label: "なし",   sub: "" },
        { value: "kau",   label: "カウ",   sub: "買いたい" },
        { value: "katta", label: "カッタ", sub: "買った" }
    ];
    let html = '<div class="status" data-list="' + (list || "search") + '" data-index="' + index + '">';
    // ⑲ カウとカッタは同時に選べないので、3つから1つを選ぶ切り替えボタンにする
    html += '<div class="segs" role="group" aria-label="入手の状況">';
    for (let i = 0; i < segs.length; i++){
        const on = segs[i].value === own;
        html += '<button class="seg seg_' + (segs[i].value || "none") + (on ? ' on' : '') + '" data-own="' + segs[i].value + '" aria-pressed="' + on + '">'
              + segs[i].label + (segs[i].sub ? '<small>' + segs[i].sub + '</small>' : '') + '</button>';
    }
    html += '</div>';
    html += '<div class="rating_row"><span class="rating_label"><b>ヨム</b>読みたい度</span>'
          + '<div class="rating">' + ratingButtons("yomu", s.yomu) + '</div>'
          + '<span class="rating_text">' + ratingText(s.yomu) + '</span></div>';
    html += '<div class="rating_row"><span class="rating_label"><b>ヨンダ</b>読んだ評価</span>'
          + '<div class="rating">' + ratingButtons("yonda", s.yonda) + '</div>'
          + '<span class="rating_text">' + ratingText(s.yonda) + '</span></div>';
    html += '</div>';
    return html;
}

// 表紙（ない本は「画像なし」）
function coverHtml(book, size){
    if (book.thumbnail) {
        return '<img src="' + escapeHtml(book.thumbnail) + '" alt="" class="cover cover_' + size + '">';
    }
    return '<div class="cover cover_' + size + ' no_image">画像なし</div>';
}

// 題名（詳細ページへのリンク。新しいタブで開く）
function titleHtml(book){
    if (book.link) {
        return '<a href="' + escapeHtml(book.link) + '" target="_blank" rel="noopener">' + escapeHtml(book.title) + '</a>';
    }
    return escapeHtml(book.title);
}

// ===== ㉒ 買った本を目立たせる・同じ作品を見つける =====

// 文字を比べやすい形にそろえる（全角・半角、大文字・小文字、空白や「・」の違いをなくす）
function normalizeText(str){
    return String(str || "").normalize("NFKC").toLowerCase().replace(/[\s・･]/g, "");
}

// 作品を見分けるキー（書名＋著者）。版が違っても同じ作品なら同じキーになる
// 著者が「不明」の本は、書名だけでは別の作品かもしれないので比べない
function workKey(book){
    if (!book || !book.authors || book.authors === "不明") return "";
    return normalizeText(book.title) + "|" + normalizeText(book.authors);
}

// 買った本（カッタ）の作品キーの一覧 { 作品キー: [本のキー, …] }
function ownedWorks(){
    const works = {};
    const list = statusList();
    for (let i = 0; i < list.length; i++){
        if (!list[i].katta) continue;
        const wk = workKey(list[i].book);
        if (!wk) continue;
        works[wk] = (works[wk] || []).concat(bookKey(list[i].book));
    }
    return works;
}

// 1冊について「買った本か」「同じ作品の別の本を買っているか」を調べる
function ownInfo(book, works){
    const katta = getStatus(book).katta;
    const same = (works[workKey(book)] || []).filter(function(k){ return k !== bookKey(book); });
    return { katta: katta, sameTitle: !katta && same.length > 0 };
}

const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ALERT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5v.5"/></svg>';

// カードの左上に出す目印
function flagsHtml(info){
    if (info.katta) {
        return '<span class="flag flag_katta">' + CHECK_SVG + '購入済み</span>';
    }
    if (info.sameTitle) {
        return '<span class="flag flag_same">' + ALERT_SVG + '同じタイトル・著者の本を持っています（別の版）</span>';
    }
    return "";
}

// 一覧のカードすべてに、目印と背景色を付け直す
function decorateCards($container, books){
    const works = ownedWorks();
    $container.find(".book_card").each(function(){
        const info = ownInfo(books[$(this).attr("data-index")], works);
        $(this).toggleClass("is_katta", info.katta).toggleClass("is_same", info.sameTitle);
        $(this).find(".card_flags").html(flagsHtml(info));
    });
}

// 検索結果の一番上に「この中に買った本が○冊あります」とまとめて出す
function updateOwnedSummary(){
    const works = ownedWorks();
    let katta = 0;
    let same = 0;
    for (let i = 0; i < currentBooks.length; i++){
        const info = ownInfo(currentBooks[i], works);
        if (info.katta) katta++;
        if (info.sameTitle) same++;
    }
    if (katta === 0 && same === 0) {
        $("#owned_summary").prop("hidden", true);
        return;
    }
    const parts = [];
    if (katta > 0) parts.push("買った本が " + katta + " 冊");
    if (same > 0) parts.push("持っている本と同じタイトル・著者の本が " + same + " 冊");
    let text = "この中に" + parts.join("、") + "あります";
    if (shownCount < currentBooks.length) {
        text += "（「もっと見る」で出てくる本も含みます）";
    }
    $("#owned_summary").prop("hidden", false).find("span").text(text);
}

// さがすの一覧の目印とまとめを、すべて新しくする
function refreshSearchDecorations(){
    decorateCards($("#list"), currentBooks);
    updateOwnedSummary();
}

// ===== ⑧ 検索結果の一覧を表示する =====

// ㉑ 画面に一度に出す件数と、API から一度に受け取る件数
const PAGE_SIZE = 10;
const FETCH_SIZE = 20;

// ㉑ 「もっと見る」のための情報
let shownCount = 0;      // いま画面に出している件数
let resultMeta = "";     // 見出しの下に出す説明
let apiMore = null;      // API から続きを取れるとき { keyword, nextIndex, total }。取れないときは null

// 本1冊分のカードを作る
function cardHtml(book, index){
    let html = '<article class="book_card" data-index="' + index + '">';
    // ㉒ 購入済み・別の版の目印を出す場所（中身は decorateCards で入れる）
    html += '<div class="card_flags"></div>';
    html += '<div class="book_info">' + coverHtml(book, "large");
    html += '<div class="book_text"><h2 class="book_title">' + titleHtml(book) + '</h2>';
    html += '<p class="book_author">' + escapeHtml(book.authors) + '</p>';
    html += '<p class="book_publisher">' + escapeHtml(book.publisher) + '</p></div></div>';
    html += statusHtml(book, index);
    html += '</article>';
    return html;
}

// ⑲ 本を1冊ずつカードにして並べる（㉑ はじめは10件だけ出す）
// more には API から続きを取るための情報を渡す（保存した結果などは null）
function render(books, title, meta, more){
    currentBooks = books;
    resultMeta = meta || "ステータスは自動で保存されます";
    apiMore = more || null;
    shownCount = 0;
    $("#list").empty();
    // ⑲ いま何を表示しているかを見出しに出す
    $("#result_title").text(title);
    showMore();
    fillStatusBooks(books);
}

// ㉑ まだ出していない本を、次の10件まで画面に足す
function showMore(){
    const from = shownCount;
    const to = Math.min(shownCount + PAGE_SIZE, currentBooks.length);
    let view = "";
    for (let i = from; i < to; i++){
        view += cardHtml(currentBooks[i], i);
    }
    $("#list").append(view);
    shownCount = to;
    updateMore();
    refreshSearchDecorations();
    // 2回目からは、足した最初の本にフォーカスを移す（キーボードで続きを読めるように）
    if (from > 0) {
        $("#list .book_card").eq(from).find(".book_title a").focus();
    }
}

// ㉑ 件数の表示と「もっと見る」ボタンを新しくする
function updateMore(){
    // API の全件数がわかるときはそれを、わからないときは受け取った件数を出す
    const total = apiMore ? Math.max(apiMore.total, currentBooks.length) : currentBooks.length;
    $("#result_meta").text(shownCount + "件を表示（全" + total + "件） ・ " + resultMeta);
    const hasMore = shownCount < currentBooks.length || (apiMore !== null && apiMore.nextIndex < apiMore.total);
    $("#more_box").prop("hidden", !hasMore);
    $("#btn_more").prop("disabled", false).text("もっと見る");
}

// ㉑ 「もっと見る」ボタン
$("#btn_more").on("click", function(){
    // 受け取り済みの本がまだ残っていれば、それを出す
    if (shownCount < currentBooks.length) {
        showMore();
        return;
    }
    // 出し切ったら、API から次の20件を受け取る
    if (apiMore === null || apiMore.nextIndex >= apiMore.total) return;
    $("#btn_more").prop("disabled", true).text("読み込み中…");
    $.getJSON(apiUrl(apiMore.keyword, apiMore.nextIndex))
        .done(function(data){
            // 同じ本が二重に返ってくることがあるので、まだない本だけ足す
            const ids = currentBooks.map(function(b){ return b.id; });
            const books = toBooks(data.items || []).filter(function(b){ return ids.indexOf(b.id) === -1; });
            currentBooks = currentBooks.concat(books);
            apiMore.nextIndex += FETCH_SIZE;
            // もう本が返ってこないときは、続きはないものとする
            if (!data.items || data.items.length === 0) {
                apiMore.total = 0;
            }
            fillStatusBooks(books);
            storeSet("books", currentBooks);
            showMore();
        })
        .fail(function(xhr){
            console.error("取得失敗:", xhr.status, xhr.responseJSON);
            updateMore();
            showToast("続きの読み込みに失敗しました（エラーコード：" + xhr.status + "）");
        });
});

// ⑪ メッセージを一覧の場所に表示する関数
function showMessage(msg){
    currentBooks = [];
    shownCount = 0;
    apiMore = null;
    $("#list").html('<p class="message">' + escapeHtml(msg) + '</p>');
    $("#more_box").prop("hidden", true);
    $("#owned_summary").prop("hidden", true);
    $("#result_title").text("キーワードで本をさがそう");
    $("#result_meta").text("ステータスは自動で保存されます");
}

// ⑳ ステータス欄がどの本のものかを調べる（さがすの一覧か、マイ本棚の一覧か）
function bookOfStatus($status){
    const books = $status.attr("data-list") === "shelf" ? shelfBooks : currentBooks;
    return books[$status.attr("data-index")];
}

// ステータス欄を作り直し、押したボタンにフォーカスを戻す（キーボードで操作している人のため）
function refreshStatus($status, selector){
    const index = $status.attr("data-index");
    const list = $status.attr("data-list");
    const $new = $(statusHtml(bookOfStatus($status), index, list));
    $status.replaceWith($new);
    $new.find(selector).focus();
    // ⑳ マイ本棚で変えたときは、冊数の表示も新しくする
    if (list === "shelf") {
        renderFilters();
        decorateCards($("#shelf_list"), shelfBooks);
    } else {
        // ㉒ カッタにすると、ほかの版の本にも注意が出るので、一覧全体を付け直す
        refreshSearchDecorations();
        renderMine(mineKeyword);
    }
}

// カウ・カッタ・なし を選ぶ（さがす・マイ本棚のどちらでも使う）
$("#list, #shelf_list").on("click", ".seg", function(){
    const $status = $(this).closest(".status");
    const book = bookOfStatus($status);
    const own = $(this).attr("data-own");
    const s = getStatus(book);
    s.kau = (own === "kau");
    s.katta = (own === "katta");
    setStatus(book, s);
    refreshStatus($status, '.seg[data-own="' + own + '"]');
});

// ヨム・ヨンダのアイコンを押したら、その数で評価する（同じ数をもう一度押すと 0 に戻す）
$("#list, #shelf_list").on("click", ".rate_btn", function(){
    const $status = $(this).closest(".status");
    const book = bookOfStatus($status);
    const type = $(this).attr("data-type");
    const value = Number($(this).attr("data-value"));
    const s = getStatus(book);
    s[type] = (s[type] === value) ? 0 : value;
    setStatus(book, s);
    refreshStatus($status, '.rate_btn[data-type="' + type + '"][data-value="' + value + '"]');
});

// ===== キーワードで検索する =====

// ③ 検索の URL を作る（㉑ maxResults：受け取る件数、startIndex：何件目から受け取るか）
function apiUrl(str, startIndex){
    return "https://www.googleapis.com/books/v1/volumes?q=" + encodeURIComponent(str)
         + "&langRestrict=ja&maxResults=" + FETCH_SIZE + "&startIndex=" + startIndex
         + "&key=AIzaSyCOg6fCj03LGJGtQe-ygqdBQVC3xRkmr-g";
}

// ⑦ API の結果から、必要な情報だけを取り出して配列にする
function toBooks(items){
    const books = [];
    for (let i = 0; i < items.length; i++){
        let item = items[i];
        // ⑭ 表紙画像のURL（ない本もある。http は https にそろえる）
        const images = item.volumeInfo.imageLinks;
        const thumbnail = images ? images.thumbnail.replace("http://", "https://") : "";
        books.push({
            // ⑯ ステータスを本ごとに保存するための ID
            id: item.id,
            title: item.volumeInfo.title,
            // ② 情報がないときは「不明」と表示
            authors: (item.volumeInfo.authors || ["不明"]).join(", "),
            publisher: item.volumeInfo.publisher || "不明",
            thumbnail: thumbnail,
            link: item.volumeInfo.infoLink || ""
        });
    }
    return books;
}

function search(str){
    console.log("keyword:" + str);
    // ④ 空欄チェック
    if (str.trim() === "") {
        showToast("キーワードを入力してください");
        $("#keyword").focus();
        return;
    }
    $("#keyword").val(str);
    // ㉓ まずマイ本棚から探して出す（通信を待たずにすぐわかる）
    renderMine(str);
    // ③ キーワードをURL用に変換（はじめは0件目から）
    const q_str = apiUrl(str, 0);
    console.log("serch_url:" +q_str);
    $("#list").html('<p class="message">検索しています…</p>');
    $("#more_box").prop("hidden", true);
    //JSONを取得
    $.getJSON(q_str)
        .done(function(data){
            console.dir(data);
            addRecent(str);
            // ① 0件のとき
            if (!data.items) {
                showMessage("「" + str + "」に当てはまる本は見つかりませんでした");
                return;
            }
            // ⑦ 必要な情報だけを取り出して配列にする
            const books = toBooks(data.items);
            //　検索結果を出力（㉑ 続きを取るための情報も渡す）
            render(books, "「" + str + "」の検索結果", "", {
                keyword: str,
                nextIndex: FETCH_SIZE,
                total: data.totalItems || 0
            });
            currentKeyword = str;
            //　⑦ HTMLではなくデータをローカルストレージに保存
            storeSet("books", books);
            storeSet("keyword", str);
            storeSet("total", data.totalItems || 0);
        })
        // ⑤ 通信エラーのとき
        .fail(function(xhr){
            console.error("取得失敗:", xhr.status, xhr.responseJSON);
            showMessage("検索に失敗しました（エラーコード：" + xhr.status + "）");
        });
}

$("#btn_search").on("click", function(){
    search($("#keyword").val());
});

// ⑬ 入力欄で Enter キーを押したら検索する
$("#keyword").on("keydown", function(e){
    // 日本語の変換を確定する Enter では検索しない
    if (e.key === "Enter" && !e.originalEvent.isComposing) {
        search($("#keyword").val());
    }
});

// ===== ⑲ 最近の検索キーワード（「前回の検索結果を見る」のかわり） =====

function loadRecent(){
    return storeGet("recent", []);
}

// 新しいものを先頭に、同じキーワードは1つにして、5つまで残す
function addRecent(str){
    const recent = loadRecent().filter(function(k){ return k !== str; });
    recent.unshift(str);
    storeSet("recent", recent.slice(0, 5));
    renderRecent();
}

function renderRecent(){
    const recent = loadRecent();
    $("#recent").empty();
    if (recent.length === 0) return;
    $("#recent").append("最近の検索：");
    for (let i = 0; i < recent.length; i++){
        $("#recent").append($('<button class="recent_link"></button>').text(recent[i]));
    }
}

$("#recent").on("click", ".recent_link", function(){
    search($(this).text());
});

// ===== ⑮ 検索結果に名前をつけて保存する =====

// 保存した一覧をローカルストレージから読み込む（ないときは空の配列）
function loadSaved(){
    return storeGet("saved", []);
}

// 保存した一覧をローカルストレージに書き込む
function storeSaved(saved){
    storeSet("saved", saved);
}

// 保存した一覧を画面に表示する（マイ本棚の左側）
function renderSaved(){
    const saved = loadSaved();
    $("#saved_list").empty();
    if (saved.length === 0) {
        $("#saved_list").append('<li class="saved_empty">まだ保存していません</li>');
        return;
    }
    for (let i = 0; i < saved.length; i++){
        // 名前は利用者が入力した文字なので、.text() で安全に表示する
        const $open = $('<button class="btn_open"></button>').text(saved[i].name).attr("data-index", i);
        const $count = $('<span class="saved_count"></span>').text(saved[i].books.length + "件");
        const $del = $('<button class="btn_delete">×</button>')
            .attr({ "data-index": i, "aria-label": "「" + saved[i].name + "」を削除" });
        $("#saved_list").append($("<li></li>").append($open, $count, $del));
    }
}

// 保存の入力欄を開け閉めする
function toggleSaveForm(open){
    $("#save_form").prop("hidden", !open);
    $("#btn_save_open").attr("aria-expanded", open);
    if (open) {
        $("#save_name").val(currentKeyword).focus();
    }
}

$("#btn_save_open").on("click", function(){
    if (currentBooks.length === 0) {
        showToast("保存する検索結果がありません。先に検索してください");
        return;
    }
    toggleSaveForm($("#save_form").prop("hidden"));
});

$("#btn_save_cancel").on("click", function(){
    toggleSaveForm(false);
});

// 「保存する」ボタン
$("#btn_save").on("click", function(){
    const name = $("#save_name").val().trim();
    if (name === "") {
        showToast("保存する名前を入力してください");
        $("#save_name").focus();
        return;
    }
    const saved = loadSaved();
    const data = { name: name, keyword: currentKeyword, books: currentBooks };
    // 同じ名前があれば上書きするか確認する
    let sameIndex = -1;
    for (let i = 0; i < saved.length; i++){
        if (saved[i].name === name) {
            sameIndex = i;
        }
    }
    if (sameIndex >= 0) {
        if (!confirm("「" + name + "」はすでにあります。上書きしますか？")) {
            return;
        }
        saved[sameIndex] = data;
    } else {
        saved.push(data);
    }
    storeSaved(saved);
    toggleSaveForm(false);
    showToast("「" + name + "」として保存しました");
});

// 保存名の入力欄で Enter キーを押したら保存する
$("#save_name").on("keydown", function(e){
    if (e.key === "Enter" && !e.originalEvent.isComposing) {
        $("#btn_save").click();
    }
});

// 保存した結果を開く（「さがす」に切り替えて表示する）
$("#saved_list").on("click", ".btn_open", function(){
    const item = loadSaved()[$(this).attr("data-index")];
    switchView("search");
    toggleSaveForm(false);
    render(item.books, "「" + item.name + "」", "保存した検索結果");
    currentKeyword = item.keyword;
    $("#keyword").val(item.keyword);
    renderMine(item.keyword);
});

// 保存した結果を削除する
$("#saved_list").on("click", ".btn_delete", function(){
    const saved = loadSaved();
    const index = Number($(this).attr("data-index"));
    if (!confirm("「" + saved[index].name + "」を削除しますか？")) {
        return;
    }
    const name = saved[index].name;
    saved.splice(index, 1);
    storeSaved(saved);
    renderSaved();
    showToast("「" + name + "」を削除しました");
});

// ===== ⑰ マイ本棚：ステータスで絞り込む =====

// 絞り込みの部分を表示する（⑳ 本棚でステータスを変えたときも、冊数を新しくするために呼ぶ）
function renderFilters(){
    const list = statusList();

    // 入手（すべて・カウ・カッタ）のボタン。それぞれ何冊あるかも出す
    const chips = [
        { value: "all",   label: "すべて" },
        { value: "kau",   label: "カウ" },
        { value: "katta", label: "カッタ" }
    ];
    let chipHtml = "";
    for (let i = 0; i < chips.length; i++){
        const v = chips[i].value;
        const count = list.filter(function(s){ return v === "all" || ownOf(s) === v; }).length;
        const on = filter.own === v;
        chipHtml += '<button class="chip chip_' + v + (on ? ' on' : '') + '" data-own="' + v + '" aria-pressed="' + on + '">'
                  + chips[i].label + ' <span>' + count + '</span></button>';
    }
    $("#filter_own").html(chipHtml);

    // ヨム・ヨンダは、評価と同じアイコンで「この数以上」を選ぶ
    $("#filter_yomu").html(ratingButtons("yomu", filter.yomu));
    $("#filter_yonda").html(ratingButtons("yonda", filter.yonda));
    $("#filter_yomu_text").text(filter.yomu ? filter.yomu + " 以上" : "指定なし");
    $("#filter_yonda_text").text(filter.yonda ? filter.yonda + " 以上" : "指定なし");
}

// マイ本棚を表示する（絞り込みと本の一覧）
function renderShelf(){
    renderFilters();
    const list = statusList();

    // 条件に合う本を集める（条件はすべて満たすもの）
    const books = list.filter(function(s){
        return (filter.own === "all" || ownOf(s) === filter.own)
            && s.yomu >= filter.yomu
            && s.yonda >= filter.yonda
            && matchesKeyword(s.book, filter.text);
    });

    // 条件を文字にする
    const conditions = [];
    if (filter.text.trim()) conditions.push("「" + filter.text.trim() + "」を含む");
    if (filter.own === "kau") conditions.push("カウ");
    if (filter.own === "katta") conditions.push("カッタ");
    if (filter.yomu) conditions.push("ヨム" + filter.yomu + "以上");
    if (filter.yonda) conditions.push("ヨンダ" + filter.yonda + "以上");
    $("#shelf_count").text(books.length + "冊");
    $("#filter_summary").text("・ " + (conditions.length ? conditions.join("・") : "ステータスを付けた本すべて"));

    // 本の一覧
    shelfBooks = books.map(function(s){ return s.book; });
    if (books.length === 0) {
        const msg = list.length === 0
            ? "まだステータスを付けた本がありません。「さがす」で本を探して、カウ・ヨムなどを付けてみましょう。"
            : "この条件に当てはまる本はありません。条件をゆるめてみてください。";
        $("#shelf_list").html('<p class="message">' + msg + '</p>');
        return;
    }
    // ⑳ さがすと同じステータス欄を付けて、本棚でもステータスを変えられるようにする
    // （変えても本はすぐには消えない。絞り込みを選び直すと、条件に合わない本が外れる）
    let view = "";
    for (let i = 0; i < shelfBooks.length; i++){
        const book = shelfBooks[i];
        view += '<article class="book_card shelf_card" data-index="' + i + '">';
        view += '<div class="card_flags"></div>';
        view += '<div class="book_info">' + coverHtml(book, "small");
        view += '<div class="book_text"><h3 class="book_title">' + titleHtml(book) + '</h3>';
        view += '<p class="book_publisher">' + escapeHtml(book.authors) + ' ・ ' + escapeHtml(book.publisher) + '</p></div></div>';
        view += statusHtml(book, i, "shelf");
        view += '</article>';
    }
    $("#shelf_list").html(view);
    // ㉒ 本棚でも、購入済み・別の版の目印を付ける
    decorateCards($("#shelf_list"), shelfBooks);
}

// ===== ㉓ 「持ってたっけ？」をすぐ確かめる =====

// 本が、キーワードの言葉をすべて含んでいるか（書名・著者・出版社から探す。空白で区切ると「かつ」になる）
function matchesKeyword(book, keyword){
    const words = String(keyword || "").normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return true;
    const text = normalizeText(book.title + " " + book.authors + " " + book.publisher);
    return words.every(function(w){ return text.indexOf(normalizeText(w)) !== -1; });
}

// マイ本棚の文字検索（打つたびにすぐ絞り込む）
$("#shelf_keyword").on("input", function(){
    filter.text = $(this).val();
    renderShelf();
});

// さがすの結果の上に「マイ本棚にある本」を出す（Google Books の結果とは分けて出す）
function renderMine(keyword){
    mineKeyword = keyword || "";
    if (!mineKeyword.trim()) {
        $("#mine_box").prop("hidden", true);
        return;
    }
    const books = statusList().filter(function(s){ return matchesKeyword(s.book, mineKeyword); });
    $("#mine_box").prop("hidden", false);
    $("#mine_title").text("「" + mineKeyword + "」に当てはまる本：" + books.length + "冊");
    $("#btn_mine_open").prop("hidden", books.length === 0);
    if (books.length === 0) {
        $("#mine_list").html('<p class="mine_empty">マイ本棚にはありません（まだ持っていない本です）</p>');
        return;
    }
    let view = "";
    for (let i = 0; i < books.length; i++){
        const s = books[i];
        const own = ownOf(s);
        view += '<div class="mine_row">' + coverHtml(s.book, "small");
        view += '<div class="book_text"><p class="mine_book_title">' + titleHtml(s.book) + '</p>';
        view += '<p class="book_publisher">' + escapeHtml(s.book.authors) + ' ・ ' + escapeHtml(s.book.publisher) + '</p></div>';
        view += '<div class="badges">';
        if (own) {
            view += '<span class="badge badge_' + own + '">' + (own === "katta" ? CHECK_SVG + "購入済み" : "カウ（買いたい）") + '</span>';
        }
        if (s.yomu) view += '<span class="badge">ヨム ' + s.yomu + '/5</span>';
        if (s.yonda) view += '<span class="badge">ヨンダ ' + s.yonda + '/5</span>';
        view += '</div></div>';
    }
    $("#mine_list").html(view);
}

// 「マイ本棚で見る」：マイ本棚に切り替えて、同じキーワードで絞り込む
$("#btn_mine_open").on("click", function(){
    filter = { own: "all", yomu: 0, yonda: 0, text: mineKeyword };
    $("#shelf_keyword").val(mineKeyword);
    switchView("shelf");
});

// 入手の条件を選ぶ
$("#filter_own").on("click", ".chip", function(){
    filter.own = $(this).attr("data-own");
    renderShelf();
    $('#filter_own .chip[data-own="' + filter.own + '"]').focus();
});

// ヨム・ヨンダの条件を選ぶ（同じ数をもう一度押すと「指定なし」に戻す）
$(".filter_box").on("click", ".rate_btn", function(){
    const type = $(this).attr("data-type");
    const value = Number($(this).attr("data-value"));
    filter[type] = (filter[type] === value) ? 0 : value;
    renderShelf();
    $('.filter_box .rate_btn[data-type="' + type + '"][data-value="' + value + '"]').focus();
});

// 条件をクリア
$("#btn_filter_clear").on("click", function(){
    filter = { own: "all", yomu: 0, yonda: 0, text: "" };
    $("#shelf_keyword").val("");
    renderShelf();
});

// ===== ページを開いたとき =====
renderRecent();
updateShelfTotal();
// ⑥⑲ 前回の検索結果があれば、そのまま表示する
const books_before = storeGet("books", null);
if (Array.isArray(books_before)) {
    currentKeyword = storeGet("keyword", "");
    $("#keyword").val(currentKeyword);
    // ㉓ マイ本棚にある本も一緒に出す
    renderMine(currentKeyword);
    // ㉑ 全件数を覚えていれば、前回の続きも API から取れるようにする
    const total = Number(storeGet("total", 0)) || 0;
    const more = (currentKeyword && total > 0)
        ? { keyword: currentKeyword, nextIndex: Math.ceil(books_before.length / FETCH_SIZE) * FETCH_SIZE, total: total }
        : null;
    render(books_before, "「" + currentKeyword + "」の検索結果", "前回の検索結果", more);
}
