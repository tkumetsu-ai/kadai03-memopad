// ⑮ いま画面に表示している本の一覧（名前をつけて保存するときに使う）
let currentBooks = [];
let currentKeyword = "";

// ⑧ 本の一覧を表示する関数（検索時・前回の結果の両方で使う）
function render(books){
    currentBooks = books;
    let view = "";
    for (let i = 0; i < books.length; i++){
        view += '<tr>';
        // ⑭ 表紙画像（ない本は「画像なし」）
        if (books[i].thumbnail) {
            view += '<td><img src="' + books[i].thumbnail + '" alt="表紙" class="cover"></td>';
        } else {
            view += '<td class="no_image">画像なし</td>';
        }
        // ⑭ 題名を詳細ページへのリンクにする（新しいタブで開く）
        if (books[i].link) {
            view += '<td><a href="' + books[i].link + '" target="_blank" rel="noopener">' + books[i].title + '</a></td>';
        } else {
            view += '<td>' + books[i].title + '</td>';
        }
        view += '<td>' + books[i].authors + '</td>';
        view += '<td>' + books[i].publisher + '</td>';
        // ⑯ ステータス（カッタ・ヨンダ・ヨム）
        view += '<td>' + statusHtml(books[i], i) + '</td>';
        view += '</tr>';
    }
    $("#list").html(view);
    fillStatusBooks(books);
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
        localStorage.setItem("status", JSON.stringify(all));
    }
}

// ⑪ メッセージを表の中に1行で表示する関数
function showMessage(msg){
    currentBooks = [];
    $("#list").html('<tr><td colspan="5" class="message">' + msg + '</td></tr>');
}

// ===== ⑯ 本ごとのステータス（カウ・カッタ・ヨンダ・ヨム）を保存する =====
// localStorage の "status" に { 本のキー: { kau: true/false, katta: true/false, yonda: 0〜5, yomu: 0〜5, book: 本の情報 } } の形で保存する
// ヨンダは星（★）、ヨムは本のアイコン（📖）の数で5段階評価する
// （⑰ ステータスで検索したときに表に出せるよう、本の情報も一緒に保存する）

// 本を見分けるキー（GoogleBooks の ID。古い保存データで ID がない本はリンクや題名で代用）
function bookKey(book){
    return book.id || book.link || book.title;
}

// ステータス全体を読み込む（ないときは空のオブジェクト）
function loadStatus(){
    return JSON.parse(localStorage.getItem("status")) || {};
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
    localStorage.setItem("status", JSON.stringify(all));
}

// 5段階評価の1行分の HTML を作る（type は "yonda" か "yomu"）
function ratingHtml(type, label, icon, value){
    let html = '<div class="rating rating_' + type + '" data-type="' + type + '">';
    html += '<span class="rating_label">' + label + '</span>';
    for (let n = 1; n <= 5; n++){
        html += '<button class="rating_icon' + (n <= value ? ' on' : '') + '" data-value="' + n + '" title="' + n + '">' + icon + '</button>';
    }
    html += '</div>';
    return html;
}

// ステータス欄の HTML を作る
function statusHtml(book, index){
    const s = getStatus(book);
    let html = '<div class="status" data-index="' + index + '">';
    html += '<div class="marks">';
    html += '<button class="mark btn_kau' + (s.kau ? ' on' : '') + '" data-type="kau">カウ</button>';
    html += '<button class="mark btn_katta' + (s.katta ? ' on' : '') + '" data-type="katta">カッタ</button>';
    html += '</div>';
    html += ratingHtml("yonda", "ヨンダ", "★", s.yonda);
    html += ratingHtml("yomu", "ヨム", "📖", s.yomu);
    html += '</div>';
    return html;
}

// カウ・カッタのマークをクリックしたらオンオフを切り替える
// （カウとカッタは同時にオンにしない。片方をオンにしたら、もう片方はオフにする）
$("#list").on("click", ".mark", function(){
    const $status = $(this).closest(".status");
    const book = currentBooks[$status.attr("data-index")];
    const type = $(this).attr("data-type");
    const other = (type === "kau") ? "katta" : "kau";
    const s = getStatus(book);
    s[type] = !s[type];
    if (s[type]) {
        s[other] = false;
    }
    setStatus(book, s);
    $status.find(".btn_kau").toggleClass("on", s.kau);
    $status.find(".btn_katta").toggleClass("on", s.katta);
});

// ヨンダの星・ヨムの本アイコンをクリックしたら、その数で評価する（同じ数をもう一度押すと 0 に戻す）
$("#list").on("click", ".rating_icon", function(){
    const $rating = $(this).closest(".rating");
    const type = $rating.attr("data-type");
    const book = currentBooks[$(this).closest(".status").attr("data-index")];
    const s = getStatus(book);
    const value = Number($(this).attr("data-value"));
    s[type] = (s[type] === value) ? 0 : value;
    setStatus(book, s);
    $rating.find(".rating_icon").each(function(){
        $(this).toggleClass("on", Number($(this).attr("data-value")) <= s[type]);
    });
});

// ===== ⑰ ステータスで本を検索する =====

// 検索条件でも、カウとカッタは片方だけ選べるようにする
$("#filter_kau, #filter_katta").on("change", function(){
    if ($(this).prop("checked")) {
        const otherId = (this.id === "filter_kau") ? "#filter_katta" : "#filter_kau";
        $(otherId).prop("checked", false);
    }
});

$("#btn_status_search").on("click", function(){
    const kau = $("#filter_kau").prop("checked");
    const katta = $("#filter_katta").prop("checked");
    const yonda = Number($("#filter_yonda").val());
    const yomu = Number($("#filter_yomu").val());

    // 条件に合う本を集める（条件はすべて満たすもの。何も選ばないときはステータスのある本すべて）
    const all = loadStatus();
    const books = [];
    for (const key in all) {
        const s = normalizeStatus(all[key]);
        if (!s.book) continue;            // 本の情報がない古いデータは出せないので飛ばす
        if (kau && !s.kau) continue;
        if (katta && !s.katta) continue;
        if (s.yonda < yonda) continue;
        if (s.yomu < yomu) continue;
        books.push(s.book);
    }

    // 検索条件を文字にする（保存名にも使う）
    const conditions = [];
    if (kau) conditions.push("カウ");
    if (katta) conditions.push("カッタ");
    if (yonda > 0) conditions.push("ヨンダ" + yonda + "以上");
    if (yomu > 0) conditions.push("ヨム" + yomu + "以上");
    const label = "ステータス：" + (conditions.length > 0 ? conditions.join("・") : "すべて");

    if (books.length === 0) {
        showMessage("「" + label + "」に当てはまる本はありません");
        return;
    }
    render(books);
    currentKeyword = "";
    $("#save_name").val(label);
});

// データを読み込む
$("#btn_search").on("click", function(){
    const str = $("#keyword").val();
    console.log("keyword:" + str);
    // ④ 空欄チェック
    if (str.trim() === "") {
        alert("キーワードを入力してください");
        return;
    }
    // ③ キーワードをURL用に変換
    const q_str = "https://www.googleapis.com/books/v1/volumes?q=" + encodeURIComponent(str) + "&langRestrict=ja&key=AIzaSyCOg6fCj03LGJGtQe-ygqdBQVC3xRkmr-g";
    console.log("serch_url:" +q_str);
    //JSONを取得
    $.getJSON(q_str)
        .done(function(data){
            console.dir(data);
            // ① 0件のとき
            if (!data.items) {
                showMessage("見つかりませんでした");
                return;
            }
            // ⑦ 必要な情報だけを取り出して配列にする
            const books = [];
            for (let i = 0; i<data.items.length; i++){
                let item = data.items[i];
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
            //　検索結果を出力
            render(books);
            // ⑮ 保存名の欄にキーワードを入れておく（そのまま保存もできる）
            currentKeyword = str;
            $("#save_name").val(str);
            //　⑦ HTMLではなくデータをローカルストレージに保存
            localStorage.setItem("books", JSON.stringify(books));
            localStorage.setItem("keyword", str);
        })
        // ⑤ 通信エラーのとき
        .fail(function(xhr){
            console.error("取得失敗:", xhr.status, xhr.responseJSON);
            showMessage("検索に失敗しました（エラーコード：" + xhr.status + "）");
        });
});

// ⑬ 入力欄で Enter キーを押したら検索する
$("#keyword").on("keydown", function(e){
    // 日本語の変換を確定する Enter では検索しない
    if (e.key === "Enter" && !e.originalEvent.isComposing) {
        $("#btn_search").click();
    }
});

//　前回の検索結果を読み込む
$("#btn_search_before").on("click", function(){
    //ローカルストレージから前回の検索結果を読み込む
    const books_before = JSON.parse(localStorage.getItem("books"));
    console.log("books_before:", books_before);
    // ⑥ 前回の結果がないとき
    if (!books_before) {
        showMessage("前回の検索結果はありません");
        return;
    }
    // ⑦ 前回のキーワードを入力欄に戻す
    $("#keyword").val(localStorage.getItem("keyword"));
    // 前回の検索結果を出力
    render(books_before);
    currentKeyword = localStorage.getItem("keyword") || "";
    $("#save_name").val(currentKeyword);
});

// ===== ⑮ 検索結果に名前をつけて保存する =====

// 保存した一覧をローカルストレージから読み込む（ないときは空の配列）
function loadSaved(){
    return JSON.parse(localStorage.getItem("saved")) || [];
}

// 保存した一覧をローカルストレージに書き込む
function storeSaved(saved){
    localStorage.setItem("saved", JSON.stringify(saved));
}

// 保存した一覧を画面に表示する
function renderSaved(){
    const saved = loadSaved();
    $("#saved_list").empty();
    if (saved.length === 0) {
        $("#saved_list").append('<li class="saved_empty">まだ保存していません</li>');
        return;
    }
    for (let i = 0; i < saved.length; i++){
        // 名前は利用者が入力した文字なので、.text() で安全に表示する
        const $open = $('<button class="btn_open"></button>')
            .text(saved[i].name + "（" + saved[i].books.length + "件）")
            .attr("data-index", i);
        const $del = $('<button class="btn_delete" title="削除">×</button>')
            .attr("data-index", i);
        $("#saved_list").append($("<li></li>").append($open, $del));
    }
}

// 「この結果を保存」ボタン
$("#btn_save").on("click", function(){
    const name = $("#save_name").val().trim();
    if (currentBooks.length === 0) {
        alert("保存する検索結果がありません。先に検索してください");
        return;
    }
    if (name === "") {
        alert("保存する名前を入力してください");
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
    renderSaved();
    alert("「" + name + "」として保存しました");
});

// 保存名の入力欄で Enter キーを押したら保存する
$("#save_name").on("keydown", function(e){
    if (e.key === "Enter" && !e.originalEvent.isComposing) {
        $("#btn_save").click();
    }
});

// 保存した結果を開く（ボタンはあとから作られるので、親の #saved_list でクリックを受け取る）
$("#saved_list").on("click", ".btn_open", function(){
    const item = loadSaved()[$(this).attr("data-index")];
    render(item.books);
    currentKeyword = item.keyword;
    $("#keyword").val(item.keyword);
    $("#save_name").val(item.name);
});

// 保存した結果を削除する
$("#saved_list").on("click", ".btn_delete", function(){
    const saved = loadSaved();
    const index = Number($(this).attr("data-index"));
    if (!confirm("「" + saved[index].name + "」を削除しますか？")) {
        return;
    }
    saved.splice(index, 1);
    storeSaved(saved);
    renderSaved();
});

// ページを開いたときに保存した一覧を表示する
renderSaved();
