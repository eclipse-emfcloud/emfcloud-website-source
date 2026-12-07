// Adds a copy button to code blocks. Bare <pre> in .prose is wrapped in .code-block first.
(() => {
  if (!navigator.clipboard) return;
  for (const pre of document.querySelectorAll('.code-block pre, .prose pre')) {
    let block = pre.closest('.code-block');
    if (!block) {
      block = document.createElement('div');
      block.className = 'code-block';
      pre.replaceWith(block);
      block.append(pre);
    }
    if (block.querySelector('.copy-button')) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-button';
    button.textContent = 'Copy';
    button.setAttribute('aria-live', 'polite');
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText.replace(/\n$/, ''));
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy failed';
      }
      setTimeout(() => (button.textContent = 'Copy'), 2000);
    });
    block.append(button);
  }
})();
