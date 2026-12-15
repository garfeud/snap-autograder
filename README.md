![Berkeley Snap! Testing and Autograding banner showing test cases flowing into a results checklist](docs/images/readme-header.png)

# Snap! Testing and Autograding

Write tests in [Berkeley's Snap! visual programming language](https://snap.berkeley.edu/), then review submissions in the editor or grade a folder of project exports with Puppeteer. Both tools run the same Snap! grading code.

## Design philosophy

The goal is to make autograding possible in vanilla Snap!. The testing blocks were built directly in Snap! first. The JavaScript tools came later to make it easier for instructors to write and export suites, run them across submissions, and share results. They use Snap!'s existing JavaScript interfaces. Students work in the standard Snap! editor with the starter project and need no JavaScript, Tampermonkey, or Puppeteer.

The project was inspired by a [timestamped demo](https://youtu.be/yi2uV1vvOcA?t=943) from the Snap!Con 2023 talk [*The Joys and Challenges of Autograding Snap! in BJC with No Late Penalties*](https://www.snapcon.org/conferences/2023/program/proposals/641).

## Assignment workflow

1. **Create a starter project.** Include the reporters or predicates students will implement. Define the inputs and expected output for each block.
2. **Write and export the grading suite.** Write the full suite in your instructor copy of the starter project. Right-click the `tests` or `test report` block and choose **Export as autograder**. This downloads a `.js` file you can load in Tampermonkey, run in the browser console with the submission open in Snap!, or pass to Puppeteer.
3. **Prepare the student copy.** Share the full suite, keep a few tests for practice, or remove the tests and testing blocks to keep the starter project uncluttered.
4. **Grade submissions with your saved export.** Run the exported grader against each student's Snap! project.

### Which tests run

The export carries the instructor's original tests and testing blocks. At grading time, it loads both into the submitted project and calls the student's solution blocks. The instructor's export controls which tests run, even if students edit or remove the copies they received. That's why the student starter can omit the entire testing library.

Exports omit instructor-defined helpers, including blocks that generate one test per list item. For separate, readable rows in Snap!'s results table, write one `expect` row per item directly in the suite before exporting.

### What the grader can assess

The grader checks values returned by reporters and predicates. Input and output behavior, such as displayed text or pen drawings, needs separate review.

Students can still design and build complete programs around the required blocks. For example, ask students to build a drawing program and test a reporter that computes the points it should draw. Review the drawing and program design by hand. For an assignment focused on the algorithm, provide the input and output code in the starter and have students implement the logic it calls.

## Install Snap! Testing and Autograding

**[Install the Tampermonkey userscript](../../releases/latest/download/snap-grading-review.user.js)**

With [Tampermonkey](https://www.tampermonkey.net/) installed, open the link and confirm **Install** in Tampermonkey. If your browser downloads the file instead, import it from **Tampermonkey Dashboard → Utilities**.

See the [latest release notes](../../releases/latest) or the [installation and update guide](.github/release-notes.md) for more details.

### Use the testing blocks directly in Snap!

**[Download the testing blocks (`testing-blocks.xml`)](../../releases/latest/download/testing-blocks.xml)**

Open your project in Snap!, then choose **File → Import…** and select the XML file, or drag the file into the editor. The blocks appear in the **Testing** category and can run entirely in Snap!. [Snap! block library instructions](https://docs.snap.berkeley.edu/building-a-block/)

## Author tests and review in Snap!

See the [factorial example](docs/factorial-example.md) for one way to lay out an assignment and give students feedback as they work.

1. [Import the XML library directly](#use-the-testing-blocks-directly-in-snap), or open **Autograder** in the Snap! toolbar and select **Add testing blocks**.
2. Put the reporter expression and the expected value into an `expect` block. Place the `expect` blocks in `tests` to build a suite.

   ![A Snap! expect block with slots for a reporter expression and an expected value](docs/images/block-expect.png)
   ![A Snap! tests block with two empty test slots](docs/images/block-tests.png)

3. Plug one `expect` block into `run` to check a single case. Plug the entire `tests` block into `test report` to see the results table.

   ![The Snap! run block with a list input for one test case](docs/images/block-run.png)

   ![An earlier Snap! suite layout with two expect cases inside tests](docs/images/block-suite-example.png)

   The suite screenshot uses the earlier `run` label. In the current library, `test report` is the outer block for the whole suite.

4. To grade submitted projects with Tampermonkey or Puppeteer, export the suite as described in the [assignment workflow](#assignment-workflow). For Puppeteer, you can also choose **Export autograder as XML** and pass it the downloaded `.xml` file.
5. For manual review, load the `.js` grader with **Load grader…**. Open a submitted project, select the target sprite or stage, and click **Grade open project**. Use **Copy rubric** or **Download rubric** to get the full results table.

Tampermonkey's menu has switches for each editor feature and a command to open the panel.

## More guides

- [Batch grading with Puppeteer](docs/puppeteer.md) covers the CLI and batch manifests.
- [Development and releases](docs/development.md) covers the source layout, builds, code checks, and publishing.

## AI disclosure

Generative AI was used in the development of this project. Portions of the source code, documentation, and release automation were generated or revised using AI tools.
