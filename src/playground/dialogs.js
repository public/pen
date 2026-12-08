/** Opens a dialog that also closes with a click beside it. That click never reaches the paper, where it would leave a dot. */
export function openDialog(dialog) {
  dialog.onclick = (event) => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    const inside = event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom;

    if (event.target === dialog && !inside) {
      dialog.close();
    }
  };

  dialog.showModal();
}
