# Example assignment: Factorial

This starter project keeps the whole test suite visible to students. It gives them two ways to check their work in Snap!: run a single case while fixing the reporter, or run the full suite to see which cases still fail.

## Starter project and individual cases

The starter already has a program that asks for a number, calls `factorial`, and displays the result. Students implement the `factorial` reporter. For this assignment, it reports the factorial of a positive integer and reports `0` for inputs of `0` or less.

The individual reporter calls are laid out in the scripts area with their expected values. Students can click any call to check that case after making a fix. The `r1` and `r2` notes connect the cases to the assignment requirements.

![Snap! starter project showing the full program, the factorial reporter requirements, and individual calls students can run](images/factorial-starter.png)

## Run the whole suite

The example adds a custom `autograde` reporter that uses `test report` to run the full suite and return its results. Students can click `autograde` whenever they want to check every case at once. The instructor can right-click the `tests` block inside its definition and choose **Export as autograder** to save the same suite for grading submissions.

![Definition of the autograde reporter with factorial expect rows for negative, zero, and positive inputs](images/factorial-autograde.png)

## Read the table

Snap!'s table view shows each test, its expected value, the reporter's actual output, and whether it passed. The starter reporter returns `0` for every input, so the two nonpositive cases pass and the five positive cases fail. The completion row shows `2/7` (29%).

![Snap! table view showing two passing cases and five failing cases for the starter factorial reporter](images/factorial-results.png)
