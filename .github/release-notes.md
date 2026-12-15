<!-- snap-autograder-install -->
## Install Snap! Testing and Autograding

<!-- snap-autograder-install-link -->

1. Install the [Tampermonkey browser extension](https://www.tampermonkey.net/). If your browser requires permission to run userscripts, follow [Tampermonkey's browser-specific instructions](https://www.tampermonkey.net/faq.php?locale=en&q=Q209).
2. Use the install link or open `snap-grading-review.user.js` under **Assets** on the latest release, then click **Install** in Tampermonkey. If your browser downloads the file instead, import it from **Tampermonkey Dashboard → Utilities**.
3. Open or reload the [Snap! editor](https://snap.berkeley.edu/snap/snap.html), then click **Autograder** in the toolbar.

## Use the testing blocks directly in Snap!

Download `testing-blocks.xml` under **Assets**. Open your project in Snap!, choose **File → Import…**, and select the XML file. The blocks appear in the **Testing** category. [Snap! block library instructions](https://docs.snap.berkeley.edu/building-a-block/)

## Get updates

- In **Tampermonkey Dashboard → Settings → Userscript Update**, choose a **Check Interval** other than **Never**. Enable **Automatic installation** if you want Tampermonkey to install updates as it finds them.
- To check immediately, open the Tampermonkey extension menu and select **Check for userscript updates**. Reload Snap! after installing an update.
- If you previously installed a local development build, install the userscript from the latest GitHub release once to pick up its update URL.
