// Opens and closes the menu on small screens. Bootstrap's CSS hides
// .collapse until it also has .show.
document.querySelectorAll('[data-toggle="collapse"]').forEach((button) => {
    const menu = document.querySelector(button.dataset.target);
    button.addEventListener("click", () => {
        const open = menu.classList.toggle("show");
        button.setAttribute("aria-expanded", String(open));
    });
});
