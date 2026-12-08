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
        view += '</tr>';
    }
    $("#list").html(view);
}

// ⑪ メッセージを表の中に1行で表示する関数
function showMessage(msg){
    currentBooks = [];
    $("#list").html('<tr><td colspan="4" class="message">' + msg + '</td></tr>');
}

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
